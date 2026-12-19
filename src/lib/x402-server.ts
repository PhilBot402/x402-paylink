import { createFacilitatorConfig } from "@coinbase/x402";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { HTTPRequestContext, RouteConfig } from "@x402/core/http";
import type { Price } from "@x402/core/types";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { declareDiscoveryExtension } from "@x402/extensions/bazaar";
import { BASE_NETWORK, BASE_USDT, SOLANA_NETWORK, type PayNetwork } from "./tokens";
import { addressFromPath, toAtomic } from "./pay";

function facilitatorClient() {
  if (process.env.FACILITATOR_URL) {
    return new HTTPFacilitatorClient({ url: process.env.FACILITATOR_URL });
  }
  if (process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET) {
    return new HTTPFacilitatorClient(
      createFacilitatorConfig(process.env.CDP_API_KEY_ID, process.env.CDP_API_KEY_SECRET),
    );
  }
  return new HTTPFacilitatorClient({ url: "https://facilitator.payai.network" });
}

export const resourceServer = new x402ResourceServer(facilitatorClient())
  .register(BASE_NETWORK, new ExactEvmScheme())
  .register(
    SOLANA_NETWORK,
    new ExactSvmScheme({ rpcUrl: process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL }),
  );

function queryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

async function paramsFromContext(context: HTTPRequestContext) {
  const adapter = context.adapter;
  let body: Record<string, unknown> = {};
  if (adapter.getMethod() === "POST" && adapter.getBody) {
    const parsed = await adapter.getBody();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  }
  const amount = String(body.amount ?? queryValue(adapter.getQueryParam?.("amount")));
  const token = String(body.token ?? queryValue(adapter.getQueryParam?.("token"))).toUpperCase();
  return { amount, token };
}

function usdcPrice(amount: string, network: PayNetwork): Price {
  return network === "solana" ? `$${amount} USDC` : `$${amount}`;
}

function usdtPrice(amount: string, network: PayNetwork): Price {
  if (network === "solana") return `$${amount} USDT`;
  return {
    asset: BASE_USDT,
    amount: toAtomic(amount),
    extra: { assetTransferMethod: "permit2", name: "USDT" },
  };
}

const discoverySchema = {
  properties: {
    amount: { type: "string", description: "USD amount, e.g. 1.50" },
    token: { type: "string", description: "USDC or USDT" },
    memo: { type: "string", description: "Optional memo" },
  },
  required: ["amount"],
};

export function routeConfig(
  network: PayNetwork,
  method: "GET" | "POST",
  token: string,
  resource: string,
  address: string,
): RouteConfig {
  const chain = network === "base" ? BASE_NETWORK : SOLANA_NETWORK;
  const payTo = (context: HTTPRequestContext) => addressFromPath(context.adapter.getPath());
  const accepts = [];
  if (!token || token === "USDC") {
    accepts.push({
      scheme: "exact",
      network: chain,
      payTo,
      price: async (context: HTTPRequestContext) => usdcPrice((await paramsFromContext(context)).amount, network),
    });
  }
  if (!token || token === "USDT") {
    accepts.push({
      scheme: "exact",
      network: chain,
      payTo,
      price: async (context: HTTPRequestContext) => usdtPrice((await paramsFromContext(context)).amount, network),
      extra: network === "base" ? { assetTransferMethod: "permit2", name: "USDT" } : undefined,
    });
  }
  const discoveryInput = { amount: "1.50", token: token || "USDC", memo: "invoice-123" };
  return {
    accepts,
    resource,
    description: `Non-custodial ${network} USDC/USDT paylink`,
    mimeType: "application/json",
    serviceName: "x402-paylink",
    tags: ["paylink", network, "usdc", "usdt"],
    extensions: {
      ...declareDiscoveryExtension(
        method === "GET"
          ? {
              input: discoveryInput,
              inputSchema: discoverySchema,
              pathParams: { address },
              pathParamsSchema: { properties: { address: { type: "string" } }, required: ["address"] },
            }
          : {
              input: discoveryInput,
              inputSchema: discoverySchema,
              bodyType: "json",
              pathParams: { address },
              pathParamsSchema: { properties: { address: { type: "string" } }, required: ["address"] },
            },
      ),
    },
  };
}

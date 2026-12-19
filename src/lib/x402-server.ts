import { createFacilitatorConfig } from "@coinbase/x402";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { HTTPRequestContext, RouteConfig } from "@x402/core/http";
import type { Price } from "@x402/core/types";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { declareDiscoveryExtension, type BodyDiscoveryExtension } from "@x402/extensions/bazaar";
import { BASE_NETWORK, BASE_USDT, SOLANA_NETWORK, explorerUrl, type PayNetwork, type TokenSymbol } from "./tokens";
import { toAtomic, type PayTarget } from "./pay";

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

async function amountFromContext(context: HTTPRequestContext) {
  const adapter = context.adapter;
  let body: Record<string, unknown> = {};
  if (adapter.getMethod() === "POST" && adapter.getBody) {
    const parsed = await adapter.getBody();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  }
  return String(body.amount ?? queryValue(adapter.getQueryParam?.("amount")));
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
  type: "object",
  properties: {
    amount: { type: "string", description: "USD amount, e.g. 1.50" },
    tokens: { type: "string", description: "USDC, USDT, or USDC,USDT" },
    label: { type: "string", description: "Optional payment label" },
  },
  required: ["amount"],
};

const receiptSchema = {
  properties: {
    ok: { type: "boolean" },
    txHash: { type: "string" },
    network: { type: "string" },
    token: { type: "string" },
    amount: { type: "string" },
    payTo: { type: "string" },
    explorerUrl: { type: "string" },
    memo: { type: "string" },
  },
  required: ["ok", "txHash", "network", "token", "amount", "payTo", "explorerUrl", "memo"],
};

export function routeConfig(
  method: "GET" | "POST",
  tokens: TokenSymbol[],
  resource: string,
  targets: PayTarget[],
  pathKey: string,
  pathValue: string,
): RouteConfig {
  const accepts = [];
  for (const target of targets) {
    const chain = target.network === "base" ? BASE_NETWORK : SOLANA_NETWORK;
    if (tokens.includes("USDC")) {
      accepts.push({
        scheme: "exact",
        network: chain,
        payTo: target.address,
        price: async (context: HTTPRequestContext) => usdcPrice(await amountFromContext(context), target.network),
      });
    }
    if (tokens.includes("USDT")) {
      accepts.push({
        scheme: "exact",
        network: chain,
        payTo: target.address,
        price: async (context: HTTPRequestContext) => usdtPrice(await amountFromContext(context), target.network),
        extra: target.network === "base" ? { assetTransferMethod: "permit2", name: "USDT" } : undefined,
      });
    }
  }
  const discoveryInput = { amount: "1.50", tokens: tokens.join(","), label: "invoice-123" };
  const payTo = targets[0];
  const txHash = payTo.network === "base" ? "0xabc123" : "5abc123";
  const output = {
    example: {
      ok: true,
      txHash,
      network: payTo.network === "base" ? BASE_NETWORK : SOLANA_NETWORK,
      token: tokens[0] ?? "USDC",
      amount: "1.50",
      payTo: payTo.address,
      explorerUrl: explorerUrl(payTo.network, txHash),
      memo: "invoice-123",
    },
    schema: receiptSchema,
  };
  const pathParams = { [pathKey]: pathValue };
  const pathParamsSchema = { properties: { [pathKey]: { type: "string" } }, required: [pathKey] };
  const resourceUrl = new URL(resource);
  const iconUrl =
    resourceUrl.protocol === "https:" &&
    resourceUrl.hostname !== "localhost" &&
    !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(resourceUrl.hostname) &&
    !resourceUrl.hostname.includes(":")
      ? `${resourceUrl.origin}/icon.png`
      : "https://x402-paylink-philbot403.vercel.app/icon.png";
  const declared = declareDiscoveryExtension(
    method === "GET"
      ? { input: discoveryInput, inputSchema: discoverySchema, pathParams, pathParamsSchema, output }
      : {
          input: discoveryInput,
          inputSchema: discoverySchema,
          bodyType: "json",
          pathParams,
          pathParamsSchema,
          output,
        },
  );
  if (method === "POST") {
    const bazaar = declared.bazaar as BodyDiscoveryExtension;
    bazaar.info.input.queryParams = discoveryInput;
    bazaar.schema.properties.input.properties.queryParams = {
      type: "object",
      properties: discoverySchema.properties,
      required: discoverySchema.required,
    };
  }
  return {
    accepts,
    resource,
    description: "Non-custodial x402 paylink for USDC and USDT on Base and Solana",
    mimeType: "application/json",
    serviceName: "x402 Paylink",
    tags: ["checkout", "links", "qr", "invoicing", "transfers"],
    iconUrl,
    extensions: {
      bazaar: {
        ...declared.bazaar,
        routeTemplate: resourceUrl.pathname.replace(pathValue, `:${pathKey}`),
      },
    },
  };
}

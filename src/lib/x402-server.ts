import { createFacilitatorConfig } from "@coinbase/x402";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { FacilitatorClient, HTTPRequestContext, RouteConfig } from "@x402/core/http";
import type { Price } from "@x402/core/types";
import { BatchSettlementEvmScheme } from "@x402/evm/batch-settlement/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { declareDiscoveryExtension, type BodyDiscoveryExtension } from "@x402/extensions/bazaar";
import { BUILDER_CODE, builderCodeResourceServerExtension, declareBuilderCodeExtension } from "@x402/extensions/builder-code";
import { getAddress, isAddress } from "viem";
import { validateSvmAddress } from "@x402/svm";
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

function payToAddress() {
  const value = process.env.PAY_TO?.trim() ?? "";
  return isAddress(value) ? getAddress(value) : undefined;
}

function batchAwareFacilitator(): FacilitatorClient {
  const inner = facilitatorClient();
  const receiver = payToAddress();
  if (!receiver || (process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET)) return inner;
  return {
    verify: (payload, requirements) => inner.verify(payload, requirements),
    settle: (payload, requirements) => inner.settle(payload, requirements),
    getSupported: async () => {
      const supported = await inner.getSupported();
      const kinds = supported.kinds.map((kind) => {
        if (kind.scheme !== "batch-settlement" || kind.network !== BASE_NETWORK) return kind;
        return {
          ...kind,
          extra: {
            ...kind.extra,
            voucherManager: ["facilitator"],
            receiverAuthorizer: receiver,
            withdrawDelay: 3600,
            delegatedRefund: true,
          },
        };
      });
      return { ...supported, kinds };
    },
  };
}

const receiver = payToAddress();

export const resourceServer = (() => {
  const server = new x402ResourceServer(batchAwareFacilitator())
    .register(BASE_NETWORK, new ExactEvmScheme())
    .register(
      SOLANA_NETWORK,
      new ExactSvmScheme({ rpcUrl: process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com" }),
    )
    .registerExtension(builderCodeResourceServerExtension);
  if (receiver) {
    server.register(BASE_NETWORK, new BatchSettlementEvmScheme(receiver, { voucherStoreMode: "facilitator" }));
  }
  return server;
})();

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

function builderCode() {
  const code = process.env.X402_BUILDER_CODE || "bc_7m4qmalr";
  if (!/^[a-z0-9_]{1,32}$/.test(code)) throw new Error("invalid X402_BUILDER_CODE");
  return declareBuilderCodeExtension(code);
}

function serviceIconUrl(resource: string) {
  const resourceUrl = new URL(resource);
  return resourceUrl.protocol === "https:" &&
    resourceUrl.hostname !== "localhost" &&
    !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(resourceUrl.hostname) &&
    !resourceUrl.hostname.includes(":")
    ? `${resourceUrl.origin}/icon.png`
    : "https://x402-paylink-philbot403.vercel.app/icon.png";
}

const discoverySchema = {
  type: "object",
  properties: {
    amount: { type: "string", description: "USD amount" },
    tokens: { type: "string", description: "USDC, USDT, or USDC,USDT" },
    label: { type: "string", description: "Optional payment label" },
    memo: { type: "string", description: "Alias for label" },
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

const PAYLINK_DESCRIPTION = "Complete a payment to the recipient in a Paylink URL.";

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
  const pathParamsSchema = {
    properties: {
      [pathKey]: {
        type: "string",
        description:
          pathKey === "targets" ? "Base and/or Solana recipient addresses" : "Base or Solana recipient address",
      },
    },
    required: [pathKey],
  };
  const resourceUrl = new URL(resource);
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
    description: PAYLINK_DESCRIPTION,
    mimeType: "application/json",
    serviceName: "x402 Paylink",
    tags: ["checkout", "links", "qr", "invoicing", "transfers"],
    iconUrl: serviceIconUrl(resource),
    extensions: {
      bazaar: {
        ...declared.bazaar,
        routeTemplate: resourceUrl.pathname.replace(pathValue, `:${pathKey}`),
      },
      [BUILDER_CODE]: builderCode(),
    },
  };
}

const createInput = {
  targets: "0x0000000000000000000000000000000000000001",
  amount: "1.50",
  tokens: ["USDC", "USDT"],
  label: "invoice-123",
};

const createInputSchema = {
  type: "object",
  properties: {
    targets: {
      description: "Base and/or Solana recipient address, or addresses",
      oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
    },
    amount: { description: "USD amount", oneOf: [{ type: "string" }, { type: "number" }] },
    tokens: {
      type: "array",
      items: { type: "string", enum: ["USDC", "USDT"] },
      description: "USDC and/or USDT",
    },
    label: { type: "string", description: "Optional payment label" },
  },
  required: ["targets", "amount"],
};

const createOutputSchema = {
  properties: {
    paylinkUrl: { type: "string" },
    apiUrl: { type: "string" },
    qrSvg: { type: "string" },
    targets: { type: "string" },
    amount: { type: "string" },
    tokens: { type: "array", items: { type: "string" } },
    label: { type: "string" },
  },
  required: ["paylinkUrl", "apiUrl", "qrSvg", "targets", "amount", "tokens", "label"],
};

export function createRouteConfig(resource: string): RouteConfig {
  const payTo = payToAddress();
  const svmPayTo = process.env.SVM_PAY_TO?.trim() ?? "";
  const accepts = [];
  if (payTo) {
    accepts.push({
      scheme: "batch-settlement",
      price: "$0.0001",
      network: BASE_NETWORK,
      payTo,
      extra: { minDeposit: "100000" },
    });
    accepts.push({ scheme: "exact", price: "$0.001", network: BASE_NETWORK, payTo });
  }
  if (svmPayTo && validateSvmAddress(svmPayTo)) {
    accepts.push({ scheme: "exact", price: "$0.001 USDC", network: SOLANA_NETWORK, payTo: svmPayTo });
  }
  const origin = new URL(resource).origin;
  const declared = declareDiscoveryExtension({
    input: createInput,
    inputSchema: createInputSchema,
    bodyType: "json",
    output: {
      example: {
        paylinkUrl: `${origin}/pay/${createInput.targets}?amount=1.50&tokens=USDC,USDT&label=invoice-123`,
        apiUrl: `${origin}/api/pay/${createInput.targets}?amount=1.50&tokens=USDC,USDT&label=invoice-123`,
        qrSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>",
        targets: createInput.targets,
        amount: "1.50",
        tokens: ["USDC", "USDT"],
        label: "invoice-123",
      },
      schema: createOutputSchema,
    },
  });
  return {
    accepts,
    resource,
    description:
      "Generate a shareable payment link and QR code for a recipient wallet, with an optional amount and memo. Ideal for invoices, checkouts, and payment requests.",
    mimeType: "application/json",
    serviceName: "x402 Paylink",
    tags: ["checkout", "links", "qr", "invoicing", "transfers"],
    iconUrl: serviceIconUrl(resource),
    extensions: {
      bazaar: { ...declared.bazaar, routeTemplate: "/api/create" },
      [BUILDER_CODE]: builderCode(),
    },
  };
}

const SITE_URL = "https://x402-paylink.vercel.app";

const free = { security: [] as [] };

const fixedPayment = {
  "x-payment-info": {
    protocols: [{ x402: {} }],
    price: { mode: "fixed", currency: "USD", amount: "0.001" },
  },
};

const dynamicPayment = {
  "x-payment-info": {
    protocols: [{ x402: {} }],
    price: { mode: "dynamic", currency: "USD", min: "0.01", max: "10000" },
  },
};

const payPathTargets = {
  name: "targets",
  in: "path",
  required: true,
  schema: { type: "string" },
  description: "Base 0x address, Solana pubkey, or Base+Solana",
};

const payPathAddress = (description: string) => ({
  name: "address",
  in: "path" as const,
  required: true,
  schema: { type: "string" },
  description,
});

const payQuery = [
  {
    name: "amount",
    in: "query",
    schema: { type: "string" },
    description: "Positive USD decimal with up to 6 places. Unpaid probes default to 0.01.",
  },
  { name: "tokens", in: "query", schema: { type: "string" }, description: "USDC, USDT, or USDC,USDT. Defaults to USDC,USDT." },
  { name: "token", in: "query", schema: { type: "string" }, description: "Alias for tokens" },
  { name: "memo", in: "query", schema: { type: "string" }, description: "Optional payment memo" },
  { name: "label", in: "query", schema: { type: "string" }, description: "Alias for memo" },
];

const payBody = {
  content: {
    "application/json": {
      schema: {
        type: "object",
        properties: {
          amount: { type: "string", description: "Positive USD decimal with up to 6 places. Unpaid probes default to 0.01." },
          tokens: { type: "string", description: "USDC, USDT, or USDC,USDT" },
          token: { type: "string", description: "Alias for tokens" },
          memo: { type: "string", description: "Optional payment memo" },
          label: { type: "string", description: "Alias for memo" },
        },
      },
    },
  },
};

const payReceipt = {
  "200": {
    description: "Settled payment receipt",
    content: { "application/json": { schema: { $ref: "#/components/schemas/Receipt" } } },
  },
  "400": { $ref: "#/components/responses/BadRequest" },
  "402": { $ref: "#/components/responses/PaymentRequired" },
};

const spec = {
  openapi: "3.1.0",
  info: {
    title: "x402 Paylink",
    version: "0.1.0",
    description:
      "Create shareable payment links and QR codes for invoices, tips, checkouts, or gas-sponsored stablecoin transfers.",
    contact: { email: "philbot402@mail.grokbot.com" },
    "x-guidance":
      "Call POST /api/create to generate a paylink and QR code. Pay a recipient with GET or POST /api/pay/{targets} using a Base address, a Solana address, or both. Unpaid requests return HTTP 402 with PAYMENT-REQUIRED. Retry with PAYMENT-SIGNATURE. Amount is a USD decimal. Unpaid probes without amount default to 0.01.",
  },
  servers: [{ url: SITE_URL }],
  tags: [
    {
      name: "Payment",
      description:
        "Unpaid requests to paid routes return HTTP 402 with PAYMENT-REQUIRED. Retry with PAYMENT-SIGNATURE. Settled responses include PAYMENT-RESPONSE. POST /api/create: Base (eip155:8453) exact at $0.001 and batch-settlement at $0.0001; Solana (solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp) exact at $0.001 USDC. Pay routes settle exact for the recipient amount on Base and Solana in USDC and/or USDT. Base USDT uses Permit2. Paid routes advertise ERC-8021 builder code bc_7m4qmalr when configured.",
    },
  ],
  paths: {
    "/llms.txt": {
      get: {
        ...free,
        summary: "LLM-oriented API summary",
        responses: {
          "200": {
            description: "Plain-text API summary",
            content: { "text/plain": { schema: { type: "string" } } },
          },
        },
      },
    },
    "/openapi.json": {
      get: {
        ...free,
        summary: "OpenAPI document",
        responses: {
          "200": {
            description: "OpenAPI 3.1.0 document",
            content: { "application/json": { schema: { type: "object" } } },
          },
        },
      },
    },
    "/": {
      get: {
        ...free,
        summary: "Create-paylink UI",
        responses: {
          "200": { description: "HTML checkout creator", content: { "text/html": { schema: { type: "string" } } } },
        },
      },
    },
    "/pay": {
      get: {
        ...free,
        summary: "Wallet checkout UI",
        parameters: [
          { name: "to", in: "query", schema: { type: "string" }, description: "Base and/or Solana recipient addresses" },
          { name: "base", in: "query", schema: { type: "string" }, description: "Base recipient address" },
          { name: "solana", in: "query", schema: { type: "string" }, description: "Solana recipient address" },
          { name: "amount", in: "query", schema: { type: "string" }, description: "USD amount" },
          { name: "tokens", in: "query", schema: { type: "string" }, description: "USDC, USDT, or USDC,USDT" },
          { name: "label", in: "query", schema: { type: "string" }, description: "Optional payment label" },
          { name: "memo", in: "query", schema: { type: "string" }, description: "Alias for label" },
        ],
        responses: {
          "200": { description: "HTML wallet checkout", content: { "text/html": { schema: { type: "string" } } } },
        },
      },
    },
    "/pay/{targets}": {
      get: {
        ...free,
        summary: "Canonical paylink checkout",
        description:
          "Browser checkout HTML. Agents should call GET or POST /api/pay/{targets}. Non-HTML requests are rewritten to that paid API.",
        parameters: [payPathTargets, ...payQuery],
        responses: {
          "200": {
            description: "Checkout HTML for browsers",
            content: {
              "text/html": { schema: { type: "string" } },
            },
          },
        },
      },
      post: {
        ...dynamicPayment,
        summary: "Pay a canonical paylink",
        description: "Rewritten to POST /api/pay/{targets}.",
        parameters: [payPathTargets, ...payQuery],
        requestBody: payBody,
        responses: payReceipt,
      },
    },
    "/api/create": {
      post: {
        ...fixedPayment,
        summary: "Create a paylink and QR code",
        description: "Price: Base exact $0.001, Base batch-settlement $0.0001, Solana exact $0.001 USDC.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/CreateRequest" } } },
        },
        responses: {
          "200": {
            description: "Paylink, API URL, and QR SVG",
            content: { "application/json": { schema: { $ref: "#/components/schemas/CreateResponse" } } },
          },
          "400": { $ref: "#/components/responses/BadRequest" },
          "402": { $ref: "#/components/responses/PaymentRequired" },
          "500": {
            description: "PAY_TO is not configured",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        },
      },
    },
    "/api/pay/{targets}": {
      get: {
        ...dynamicPayment,
        summary: "Pay a recipient",
        description: "Settles exact for the recipient amount on Base and/or Solana in USDC and/or USDT.",
        parameters: [payPathTargets, ...payQuery],
        responses: payReceipt,
      },
      post: {
        ...dynamicPayment,
        summary: "Pay a recipient",
        description: "Settles exact for the recipient amount on Base and/or Solana in USDC and/or USDT. Body values override query.",
        parameters: [payPathTargets, ...payQuery],
        requestBody: payBody,
        responses: payReceipt,
      },
    },
    "/api/pay/base/{address}": {
      get: {
        ...dynamicPayment,
        summary: "Pay a Base recipient",
        parameters: [payPathAddress("Base recipient address"), ...payQuery],
        responses: payReceipt,
      },
      post: {
        ...dynamicPayment,
        summary: "Pay a Base recipient",
        parameters: [payPathAddress("Base recipient address"), ...payQuery],
        requestBody: payBody,
        responses: payReceipt,
      },
    },
    "/api/pay/solana/{address}": {
      get: {
        ...dynamicPayment,
        summary: "Pay a Solana recipient",
        parameters: [payPathAddress("Solana recipient address"), ...payQuery],
        responses: payReceipt,
      },
      post: {
        ...dynamicPayment,
        summary: "Pay a Solana recipient",
        parameters: [payPathAddress("Solana recipient address"), ...payQuery],
        requestBody: payBody,
        responses: payReceipt,
      },
    },
    "/api/rpc/base": {
      post: {
        ...free,
        summary: "Proxy a Base JSON-RPC request",
        description:
          "Allowlisted methods: eth_chainId, eth_call, eth_blockNumber, eth_getBalance, eth_getTransactionCount, eth_getTransactionReceipt, eth_getCode, eth_estimateGas, eth_gasPrice, eth_maxPriorityFeePerGas, eth_feeHistory.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/JsonRpcRequest" } } },
        },
        responses: {
          "200": { description: "JSON-RPC response", content: { "application/json": { schema: { $ref: "#/components/schemas/JsonRpcResponse" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "403": {
            description: "Method not allowed",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
          "413": {
            description: "Payload too large",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        },
      },
    },
    "/api/rpc/solana": {
      post: {
        ...free,
        summary: "Proxy a Solana JSON-RPC request",
        description:
          "Allowlisted methods: getLatestBlockhash, getAccountInfo, getMultipleAccounts, getTokenAccountsByOwner, getTokenAccountBalance, getBalance, getMinimumBalanceForRentExemption, getFeeForMessage, getSlot, getBlockHeight, getEpochInfo.",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/JsonRpcRequest" } } },
        },
        responses: {
          "200": { description: "JSON-RPC response", content: { "application/json": { schema: { $ref: "#/components/schemas/JsonRpcResponse" } } } },
          "400": { $ref: "#/components/responses/BadRequest" },
          "403": {
            description: "Method not allowed",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
          "413": {
            description: "Payload too large",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        },
      },
    },
  },
  components: {
    responses: {
      BadRequest: {
        description: "Invalid request",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
      PaymentRequired: {
        description: "Payment Required",
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" } },
      },
      CreateRequest: {
        type: "object",
        required: ["targets", "amount"],
        properties: {
          targets: {
            description: "Base and/or Solana recipient address, or addresses. One address per chain.",
            oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
          },
          amount: { description: "Positive USD decimal with up to 6 places", oneOf: [{ type: "string" }, { type: "number" }] },
          tokens: {
            description: "USDC and/or USDT. Defaults to both.",
            oneOf: [{ type: "string" }, { type: "array", items: { type: "string", enum: ["USDC", "USDT"] } }],
          },
          label: { type: "string", description: "Optional payment label" },
        },
      },
      CreateResponse: {
        type: "object",
        required: ["paylinkUrl", "apiUrl", "qrSvg", "targets", "amount", "tokens", "label"],
        properties: {
          paylinkUrl: { type: "string" },
          apiUrl: { type: "string" },
          qrSvg: { type: "string" },
          targets: { type: "string" },
          amount: { type: "string" },
          tokens: { type: "array", items: { type: "string", enum: ["USDC", "USDT"] } },
          label: { type: "string" },
        },
      },
      Receipt: {
        type: "object",
        required: ["ok", "txHash", "network", "token", "amount", "payTo", "explorerUrl", "memo"],
        properties: {
          ok: { type: "boolean" },
          txHash: { type: "string" },
          network: { type: "string" },
          token: { type: "string", enum: ["USDC", "USDT"] },
          amount: { type: "string" },
          payTo: { type: "string" },
          explorerUrl: { type: "string" },
          memo: { type: "string" },
        },
      },
      JsonRpcRequest: {
        oneOf: [
          {
            type: "object",
            required: ["method"],
            properties: {
              jsonrpc: { type: "string" },
              id: {},
              method: { type: "string" },
              params: { type: "array" },
            },
          },
          {
            type: "array",
            items: {
              type: "object",
              required: ["method"],
              properties: {
                jsonrpc: { type: "string" },
                id: {},
                method: { type: "string" },
                params: { type: "array" },
              },
            },
          },
        ],
      },
      JsonRpcResponse: {
        oneOf: [{ type: "object" }, { type: "array", items: { type: "object" } }],
      },
    },
  },
};

export function GET() {
  return new Response(JSON.stringify(spec), {
    headers: { "Content-Type": "application/json" },
  });
}

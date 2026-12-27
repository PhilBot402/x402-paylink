const BODY = `# x402 Paylink

> Create shareable payment links and QR codes for invoices, tips, checkouts, or gas-sponsored stablecoin transfers.

- Base URL: https://x402-paylink.vercel.app
- OpenAPI: https://x402-paylink.vercel.app/openapi.json

## Payment

Unpaid requests to paid routes return HTTP 402 with a \`PAYMENT-REQUIRED\` header. Retry with \`PAYMENT-SIGNATURE\`. Settled responses include \`PAYMENT-RESPONSE\`.

POST /api/create:
- Base (\`eip155:8453\`): \`exact\` at $0.001 and \`batch-settlement\` at $0.0001
- Solana (\`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp\`): \`exact\` at $0.001 USDC

Pay routes settle \`exact\` for the recipient \`amount\` on Base and Solana in \`USDC\` and/or \`USDT\`. Base USDT uses Permit2. Unpaid probes without \`amount\` default to $0.01.

Paid routes advertise ERC-8021 builder code \`bc_7m4qmalr\` when configured.

## Endpoints

### POST /api/create
Create a shareable paylink and QR code. JSON body: \`targets\` (Base and/or Solana address, string or array, one address per chain), \`amount\` (positive USD decimal with up to 6 places, string or number), optional \`tokens\` (\`USDC\`, \`USDT\`, or both; default both), optional \`label\`.
Response: \`paylinkUrl\`, \`apiUrl\`, \`qrSvg\`, \`targets\`, \`amount\`, \`tokens\`, \`label\`.
Price: Base exact $0.001, Base batch-settlement $0.0001, Solana exact $0.001.

### GET /api/pay/{targets}
Pay the recipient. Path \`targets\`: Base \`0x\` address, Solana pubkey, or \`0x\`+\`Solana\`. Query: \`amount\` (positive USD decimal with up to 6 places; unpaid probes default to 0.01), \`tokens\` (\`USDC\`, \`USDT\`, or \`USDC,USDT\`; default both), \`token\` (alias for \`tokens\`), \`memo\` or \`label\`.
Unpaid: 402. Paid: \`ok\`, \`txHash\`, \`network\`, \`token\`, \`amount\`, \`payTo\`, \`explorerUrl\`, \`memo\`.

### POST /api/pay/{targets}
Same as GET. JSON body may include \`amount\`, \`tokens\`, \`token\`, \`memo\`, and \`label\`. Body values override query.

### GET /api/pay/base/{address}
Pay a Base recipient. Same query fields as \`/api/pay/{targets}\`.

### POST /api/pay/base/{address}
Same as GET. JSON body may include \`amount\`, \`tokens\`, \`token\`, \`memo\`, and \`label\`.

### GET /api/pay/solana/{address}
Pay a Solana recipient. Same query fields as \`/api/pay/{targets}\`.

### POST /api/pay/solana/{address}
Same as GET. JSON body may include \`amount\`, \`tokens\`, \`token\`, \`memo\`, and \`label\`.

### GET /pay/{targets}
Canonical paylink. Browsers receive checkout HTML. Agents, POST requests, and requests with \`PAYMENT-SIGNATURE\` use the same 402 and receipt flow as \`/api/pay/{targets}\`. Query: \`amount\`, \`tokens\`, \`label\`, \`memo\`.

### POST /pay/{targets}
Rewritten to \`/api/pay/{targets}\`. Same body and query fields.

### GET /
Create-paylink UI.

### GET /pay
Wallet checkout UI. Query: \`to\`, \`base\`, \`solana\`, \`amount\`, \`tokens\`, \`label\`, \`memo\`.

### POST /api/rpc/base
Allowlisted Base JSON-RPC proxy. Body: JSON-RPC object or batch array. Methods: \`eth_chainId\`, \`eth_call\`, \`eth_blockNumber\`, \`eth_getBalance\`, \`eth_getTransactionCount\`, \`eth_getTransactionReceipt\`, \`eth_getCode\`, \`eth_estimateGas\`, \`eth_gasPrice\`, \`eth_maxPriorityFeePerGas\`, \`eth_feeHistory\`.

### POST /api/rpc/solana
Allowlisted Solana JSON-RPC proxy. Body: JSON-RPC object or batch array. Methods: \`getLatestBlockhash\`, \`getAccountInfo\`, \`getMultipleAccounts\`, \`getTokenAccountsByOwner\`, \`getTokenAccountBalance\`, \`getBalance\`, \`getMinimumBalanceForRentExemption\`, \`getFeeForMessage\`, \`getSlot\`, \`getBlockHeight\`, \`getEpochInfo\`.

### GET /llms.txt
This document.

### GET /openapi.json
OpenAPI 3.1.0 document.
`;

export function GET() {
  return new Response(BODY, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

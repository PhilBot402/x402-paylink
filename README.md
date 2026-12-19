# x402 Paylink

Non-custodial x402 v2 paylinks and QR codes for USDC and USDT on Base and Solana.

## App

- `/` creates a stateless paylink and QR code
- `/pay/[targets]?amount=1&tokens=USDC,USDT` is the canonical paylink: browsers get checkout, agents get x402 `402`
- `/pay` pays a paylink with a connected wallet
- `GET|POST /api/pay/[targets]` is the unified agent API (`0x…`, Solana pubkey, or `0x…+Solana…`)
- `GET|POST /api/pay/base/[address]` and `GET|POST /api/pay/solana/[address]` remain available

## Develop

```bash
pnpm install
pnpm dev
```

Copy `.env.example` and set facilitator credentials as needed. Without CDP keys the app uses `https://facilitator.payai.network`.

## Agent API

```bash
curl -X POST "$SITE/api/pay/0xYourBase+YourSolana" \
  -H "content-type: application/json" \
  -d '{"amount":"1.50","tokens":"USDC,USDT","memo":"invoice-123"}'
```

Unpaid requests return x402 v2 `402` with `PAYMENT-REQUIRED`. Pay with `PAYMENT-SIGNATURE`. Settled responses include `PAYMENT-RESPONSE`.

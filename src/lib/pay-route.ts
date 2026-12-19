import { NextRequest, NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import { decodePaymentResponseHeader, decodePaymentSignatureHeader } from "@x402/core/http";
import { explorerUrl, tokenFromAsset, type PayNetwork } from "./tokens";
import { addressFromPath, isPayAddress, readPayParams } from "./pay";
import { resourceServer, routeConfig } from "./x402-server";

const paidHandlers = new Map<string, (request: NextRequest) => Promise<NextResponse<unknown>>>();

function canonicalResource(request: NextRequest, network: PayNetwork, address: string) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
  return `${origin.replace(/\/$/, "")}/api/pay/${network}/${address}`;
}

async function receipt(request: NextRequest, network: PayNetwork): Promise<NextResponse<unknown>> {
  const payTo = addressFromPath(request.nextUrl.pathname);
  const params = await readPayParams(request);
  if ("error" in params) return NextResponse.json({ error: params.error }, { status: 400 });
  const signature = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("payment-signature");
  const asset = signature ? decodePaymentSignatureHeader(signature).accepted.asset : "";
  const token = params.token || (asset ? tokenFromAsset(network, asset) : "USDC");
  return NextResponse.json({
    ok: true,
    txHash: "",
    network: network === "base" ? "eip155:8453" : "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
    token,
    amount: params.amount,
    payTo,
    explorerUrl: "",
    memo: params.memo,
  });
}

export function payRoute(network: PayNetwork, method: "GET" | "POST") {
  return async (request: NextRequest) => {
    const payTo = addressFromPath(request.nextUrl.pathname);
    if (!isPayAddress(network, payTo)) {
      return NextResponse.json({ error: "invalid address" }, { status: 400 });
    }
    const params = await readPayParams(request);
    if ("error" in params) return NextResponse.json({ error: params.error }, { status: 400 });

    const resource = canonicalResource(request, network, payTo);
    const key = `${network}:${method}:${params.token}:${resource}`;
    let paid = paidHandlers.get(key);
    if (!paid) {
      paid = withX402(
        (req) => receipt(req, network),
        routeConfig(network, method, params.token, resource, payTo),
        resourceServer,
      );
      paidHandlers.set(key, paid);
    }
    const response = await paid(request);
    if (response.status !== 200) return response;
    const header = response.headers.get("PAYMENT-RESPONSE") || response.headers.get("payment-response");
    if (!header) return response;
    const settle = decodePaymentResponseHeader(header);
    const body = (await response.json()) as Record<string, unknown>;
    const headers = new Headers(response.headers);
    return NextResponse.json(
      {
        ...body,
        txHash: settle.transaction,
        network: settle.network,
        explorerUrl: explorerUrl(network, settle.transaction),
      },
      { status: 200, headers },
    );
  };
}

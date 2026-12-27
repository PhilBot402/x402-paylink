import { NextRequest, NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import { decodePaymentResponseHeader, decodePaymentSignatureHeader } from "@x402/core/http";
import { BASE_NETWORK, explorerUrl, tokenFromAsset, type PayNetwork } from "./tokens";
import {
  addressFromPath,
  encodeTargets,
  isPayAddress,
  parseTargets,
  probePayAddress,
  probeTargets,
  readPayParams,
  unpaidProbePath,
  type PayTarget,
} from "./pay";
import { withUnpaidChallengeCache } from "./unpaid-cache";
import { resourceServer, routeConfig } from "./x402-server";

const paidHandlers = new Map<string, (request: NextRequest) => Promise<NextResponse<unknown>>>();

function originOf(request: NextRequest) {
  return (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
}

function networkFromCaip(network: string): PayNetwork {
  return network === BASE_NETWORK ? "base" : "solana";
}

async function receipt(request: NextRequest, targets: PayTarget[]): Promise<NextResponse<unknown>> {
  const params = await readPayParams(request);
  if ("error" in params) return NextResponse.json({ error: params.error }, { status: 400 });
  const signature = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("payment-signature");
  const accepted = signature ? decodePaymentSignatureHeader(signature).accepted : null;
  const network = accepted ? networkFromCaip(accepted.network) : targets[0].network;
  const payTo = targets.find((item) => item.network === network)?.address ?? targets[0].address;
  const token = params.tokens.length === 1 ? params.tokens[0] : accepted ? tokenFromAsset(network, accepted.asset) : "USDC";
  return NextResponse.json({
    ok: true,
    txHash: "",
    network: network === "base" ? BASE_NETWORK : "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
    token,
    amount: params.amount,
    payTo,
    explorerUrl: "",
    memo: params.memo,
  });
}

async function handlePay(
  request: NextRequest,
  method: "GET" | "POST",
  targets: PayTarget[],
  resourcePath: string,
  pathKey: string,
  pathValue: string,
) {
  const params = await readPayParams(request);
  if ("error" in params) return NextResponse.json({ error: params.error }, { status: 400 });

  const resource = `${originOf(request)}${resourcePath}`;
  const key = `${method}:${params.tokens.join(",")}:${resource}`;
  let paid = paidHandlers.get(key);
  if (!paid) {
    paid = withX402(
      (req) => receipt(req, targets),
      routeConfig(method, params.tokens, resource, targets, pathKey, pathValue),
      resourceServer,
    );
    paidHandlers.set(key, paid);
  }
  const response = await withUnpaidChallengeCache(
    request,
    `${request.method}:${params.amount}:${params.tokens.join(",")}:${resource}`,
    () => paid(request),
  );
  if (response.status !== 200) return response;
  const header = response.headers.get("PAYMENT-RESPONSE") || response.headers.get("payment-response");
  if (!header) return response;
  const settle = decodePaymentResponseHeader(header);
  const body = (await response.json()) as Record<string, unknown>;
  const headers = new Headers(response.headers);
  const network = networkFromCaip(settle.network);
  return NextResponse.json(
    {
      ...body,
      txHash: settle.transaction,
      network: settle.network,
      explorerUrl: explorerUrl(network, settle.transaction),
    },
    { status: 200, headers },
  );
}

export function payRoute(network: PayNetwork, method: "GET" | "POST") {
  return async (request: NextRequest) => {
    const payTo = unpaidProbePath(
      request,
      addressFromPath(request.nextUrl.pathname),
      probePayAddress(network),
    );
    if (!isPayAddress(network, payTo)) {
      return NextResponse.json({ error: "invalid address" }, { status: 400 });
    }
    return handlePay(request, method, [{ network, address: payTo }], `/api/pay/${network}/${payTo}`, "address", payTo);
  };
}

export function unifiedPayRoute(method: "GET" | "POST") {
  return async (request: NextRequest) => {
    const raw = unpaidProbePath(request, addressFromPath(request.nextUrl.pathname), probeTargets());
    const targets = parseTargets(raw);
    if ("error" in targets) return NextResponse.json({ error: targets.error }, { status: 400 });
    const encoded = encodeTargets(targets);
    return handlePay(request, method, targets, `/api/pay/${encoded}`, "targets", encoded);
  };
}

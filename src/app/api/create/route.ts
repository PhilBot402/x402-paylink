import { NextRequest, NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import QRCode from "qrcode";
import { isAddress } from "viem";
import { encodeTargets, parseAmount, parseTargets, parseTokens } from "@/lib/pay";
import { withUnpaidChallengeCache } from "@/lib/unpaid-cache";
import { createRouteConfig, resourceServer } from "@/lib/x402-server";

export const dynamic = "force-dynamic";

const paidHandlers = new Map<string, (request: NextRequest) => Promise<NextResponse<unknown>>>();

function originOf(request: NextRequest) {
  return (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
}

async function createPaylink(request: NextRequest): Promise<NextResponse<unknown>> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const rawTargets = Array.isArray(body.targets)
    ? body.targets.filter((item): item is string => typeof item === "string").join("+")
    : typeof body.targets === "string"
      ? body.targets
      : "";
  const targets = parseTargets(rawTargets);
  if ("error" in targets) return NextResponse.json({ error: targets.error }, { status: 400 });
  const amount = typeof body.amount === "number" ? String(body.amount) : String(body.amount ?? "");
  if (!parseAmount(amount)) {
    return NextResponse.json({ error: "amount must be a positive USD decimal with up to 6 places" }, { status: 400 });
  }
  const tokens = parseTokens(Array.isArray(body.tokens) ? body.tokens.join(",") : String(body.tokens ?? ""));
  if ("error" in tokens) return NextResponse.json({ error: tokens.error }, { status: 400 });
  if (body.label != null && typeof body.label !== "string") {
    return NextResponse.json({ error: "label must be a string" }, { status: 400 });
  }
  const label = typeof body.label === "string" ? body.label : "";
  const encoded = encodeTargets(targets);
  const origin = originOf(request);
  const query = [`amount=${amount}`, `tokens=${tokens.join(",")}`];
  if (label) query.push(`label=${encodeURIComponent(label)}`);
  const paylinkUrl = `${origin}/pay/${encoded}?${query.join("&")}`;
  const apiUrl = `${origin}/api/pay/${encoded}?${query.join("&")}`;
  const qrSvg = await QRCode.toString(paylinkUrl, { type: "svg", margin: 1 });
  return NextResponse.json({ paylinkUrl, apiUrl, qrSvg, targets: encoded, amount, tokens, label });
}

export async function POST(request: NextRequest) {
  if (!isAddress(process.env.PAY_TO || "")) {
    return NextResponse.json({ error: "PAY_TO is not configured" }, { status: 500 });
  }
  const resource = `${originOf(request)}/api/create`;
  let paid = paidHandlers.get(resource);
  if (!paid) {
    paid = withX402(createPaylink, createRouteConfig(resource), resourceServer);
    paidHandlers.set(resource, paid);
  }
  return withUnpaidChallengeCache(request, `POST:${resource}`, () => paid(request));
}

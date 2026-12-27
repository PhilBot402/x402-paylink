import { NextResponse } from "next/server";

const UNPAID_TTL_MS = 300_000;
const UNPAID_CDN_CACHE = "public, s-maxage=300, stale-while-revalidate=600";
const PAYMENT_VARY = "PAYMENT-SIGNATURE, X-PAYMENT";

type CachedChallenge = {
  status: number;
  body: string;
  headers: [string, string][];
  expires: number;
};

const unpaidChallenges = new Map<string, CachedChallenge>();

export function hasPaymentHeader(request: Request) {
  return Boolean(
    request.headers.get("payment-signature") || request.headers.get("x-payment"),
  );
}

function cachedResponse(entry: CachedChallenge) {
  return new NextResponse(entry.body, {
    status: entry.status,
    headers: entry.headers,
  });
}

function applyPaidCacheHeaders(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Vercel-CDN-Cache-Control", "no-store");
  return response;
}

function applyUnpaidCacheHeaders(headers: Headers, method: string) {
  headers.set("Vary", PAYMENT_VARY);
  if (method === "GET" || method === "HEAD") {
    headers.set("Cache-Control", "public, max-age=0");
    headers.set("Vercel-CDN-Cache-Control", UNPAID_CDN_CACHE);
    return;
  }
  headers.set("Cache-Control", "no-store");
}

export async function withUnpaidChallengeCache(
  request: Request,
  key: string,
  run: () => Promise<NextResponse<unknown>>,
) {
  if (hasPaymentHeader(request)) {
    return applyPaidCacheHeaders(await run());
  }

  const cached = unpaidChallenges.get(key);
  if (cached && cached.expires > Date.now()) {
    return cachedResponse(cached);
  }
  if (cached) unpaidChallenges.delete(key);

  const response = await run();
  if (response.status !== 402) return response;

  const headers = new Headers(response.headers);
  applyUnpaidCacheHeaders(headers, request.method);
  const body = await response.text();
  unpaidChallenges.set(key, {
    status: 402,
    body,
    headers: [...headers.entries()],
    expires: Date.now() + UNPAID_TTL_MS,
  });
  return new NextResponse(body, { status: 402, headers });
}

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function wantsCheckout(request: NextRequest) {
  if (request.headers.get("sec-fetch-mode")) return true;
  if (request.headers.get("rsc") === "1" || request.headers.get("next-router-prefetch")) return true;
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html") || accept.includes("text/x-component");
}

function decodePayPath(value: string) {
  let decoded = value;
  for (let i = 0; i < 3; i += 1) {
    if (!decoded.includes("%")) break;
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  return decoded;
}

export function proxy(request: NextRequest) {
  const paid = request.headers.get("payment-signature");
  if (request.method === "POST" || paid || !wantsCheckout(request)) {
    const url = request.nextUrl.clone();
    url.pathname = `/api/pay/${decodePayPath(request.nextUrl.pathname.slice("/pay/".length))}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/pay/:path+",
};

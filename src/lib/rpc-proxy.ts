import { NextRequest, NextResponse } from "next/server";

const MAX_BODY_BYTES = 64 * 1024;

function methodsOf(payload: unknown): string[] | null {
  const calls = Array.isArray(payload) ? payload : [payload];
  if (!calls.length) return null;
  const methods: string[] = [];
  for (const call of calls) {
    if (!call || typeof call !== "object" || typeof (call as { method?: unknown }).method !== "string") {
      return null;
    }
    methods.push((call as { method: string }).method);
  }
  return methods;
}

export async function rpcProxy(request: NextRequest, allowlist: Set<string>, upstream: string) {
  const length = Number(request.headers.get("content-length") || "0");
  if (length > MAX_BODY_BYTES) return NextResponse.json({ error: "payload too large" }, { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: "payload too large" }, { status: 413 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const methods = methodsOf(payload);
  if (!methods) return NextResponse.json({ error: "invalid json-rpc" }, { status: 400 });
  if (methods.some((method) => !allowlist.has(method))) {
    return NextResponse.json({ error: "method not allowed" }, { status: 403 });
  }
  const response = await fetch(upstream, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw,
  });
  return new NextResponse(await response.text(), {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") || "application/json" },
  });
}

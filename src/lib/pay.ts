import { isAddress } from "viem";
import { validateSvmAddress } from "@x402/svm";
import { hasPaymentHeader } from "./unpaid-cache";
import type { PayNetwork, TokenSymbol } from "./tokens";

export type PayTarget = {
  network: PayNetwork;
  address: string;
};

export type PayParams = {
  amount: string;
  tokens: TokenSymbol[];
  memo: string;
};

export const PROBE_AMOUNT = "0.01";

export function parseAmount(amount: string) {
  if (!/^\d+(\.\d{1,6})?$/.test(amount) || Number(amount) <= 0) return null;
  return amount;
}

export function toAtomic(amount: string) {
  const [whole, frac = ""] = amount.split(".");
  return (BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"))).toString();
}

export function detectNetwork(address: string): PayNetwork | null {
  if (isAddress(address)) return "base";
  if (validateSvmAddress(address)) return "solana";
  return null;
}

export function isPayAddress(network: PayNetwork, address: string) {
  return detectNetwork(address) === network;
}

const OPENAPI_PLACEHOLDER = /^\{[^}]+\}$/;
const EXAMPLE_BASE_ADDRESS = "0x0000000000000000000000000000000000000001";
const EXAMPLE_SOLANA_ADDRESS = "11111111111111111111111111111111";

function decodePathValue(value: string) {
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

function isOpenApiPlaceholder(value: string) {
  return OPENAPI_PLACEHOLDER.test(decodePathValue(value));
}

export function probePayAddress(network: PayNetwork) {
  if (network === "base") {
    const value = process.env.PAY_TO?.trim() ?? "";
    return isAddress(value) ? value : EXAMPLE_BASE_ADDRESS;
  }
  const value = process.env.SVM_PAY_TO?.trim() ?? "";
  return validateSvmAddress(value) ? value : EXAMPLE_SOLANA_ADDRESS;
}

export function probeTargets() {
  return encodeTargets([
    { network: "base", address: probePayAddress("base") },
    { network: "solana", address: probePayAddress("solana") },
  ]);
}

export function unpaidProbePath(request: Request, raw: string, fallback: string) {
  if (hasPaymentHeader(request) || !isOpenApiPlaceholder(raw)) return raw;
  return fallback;
}

export function encodeTargets(targets: PayTarget[]) {
  const base = targets.find((item) => item.network === "base")?.address;
  const solana = targets.find((item) => item.network === "solana")?.address;
  return [base, solana].filter(Boolean).join("+");
}

export function parseTargets(raw: string): PayTarget[] | { error: string } {
  const parts = decodeURIComponent(raw)
    .replace(/ /g, "+")
    .split(/[+,]/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (!parts.length) return { error: "invalid address" };
  const targets: PayTarget[] = [];
  for (const address of parts) {
    const network = detectNetwork(address);
    if (!network) return { error: "invalid address" };
    if (targets.some((item) => item.network === network)) return { error: "one address per chain" };
    targets.push({ network, address });
  }
  return targets;
}

export function parseTokens(raw: string): TokenSymbol[] | { error: string } {
  if (!raw) return ["USDC", "USDT"];
  const tokens = raw
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
  if (!tokens.length || tokens.some((item) => item !== "USDC" && item !== "USDT")) {
    return { error: "token must be USDC or USDT" };
  }
  return [...new Set(tokens)] as TokenSymbol[];
}

export async function readPayParams(request: Request): Promise<PayParams | { error: string }> {
  const url = new URL(request.url);
  let body: Record<string, unknown> = {};
  if (request.method === "POST") {
    try {
      body = (await request.clone().json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }
  const rawAmount = String(body.amount ?? url.searchParams.get("amount") ?? "").trim();
  const amount = rawAmount || (hasPaymentHeader(request) ? "" : PROBE_AMOUNT);
  const tokens = parseTokens(
    String(body.tokens ?? url.searchParams.get("tokens") ?? body.token ?? url.searchParams.get("token") ?? ""),
  );
  const memo = String(body.memo ?? body.label ?? url.searchParams.get("memo") ?? url.searchParams.get("label") ?? "");
  if (!parseAmount(amount)) return { error: "amount must be a positive USD decimal with up to 6 places" };
  if ("error" in tokens) return tokens;
  return { amount, tokens, memo };
}

export function addressFromPath(pathname: string) {
  return decodePathValue(pathname.split("/").filter(Boolean).at(-1) ?? "");
}

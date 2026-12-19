import { isAddress } from "viem";
import { validateSvmAddress } from "@x402/svm";
import type { PayNetwork, TokenSymbol } from "./tokens";

export type PayParams = {
  amount: string;
  token: TokenSymbol | "";
  memo: string;
};

export function parseAmount(amount: string) {
  if (!/^\d+(\.\d{1,6})?$/.test(amount) || Number(amount) <= 0) return null;
  return amount;
}

export function toAtomic(amount: string) {
  const [whole, frac = ""] = amount.split(".");
  return (BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"))).toString();
}

export function isPayAddress(network: PayNetwork, address: string) {
  return network === "base" ? isAddress(address) : validateSvmAddress(address);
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
  const amount = String(body.amount ?? url.searchParams.get("amount") ?? "");
  const tokenRaw = String(body.token ?? url.searchParams.get("token") ?? "").toUpperCase();
  const memo = String(body.memo ?? url.searchParams.get("memo") ?? "");
  if (!parseAmount(amount)) return { error: "amount must be a positive USD decimal with up to 6 places" };
  if (tokenRaw && tokenRaw !== "USDC" && tokenRaw !== "USDT") return { error: "token must be USDC or USDT" };
  return { amount, token: tokenRaw as TokenSymbol | "", memo };
}

export function addressFromPath(pathname: string) {
  return decodeURIComponent(pathname.split("/").filter(Boolean).at(-1) ?? "");
}

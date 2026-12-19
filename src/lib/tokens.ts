export const BASE_NETWORK = "eip155:8453" as const;
export const SOLANA_NETWORK = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" as const;

export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
export const BASE_USDT = "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2" as const;
export const SOLANA_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SOLANA_USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
export const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;

export type TokenSymbol = "USDC" | "USDT";
export type PayNetwork = "base" | "solana";

export function tokenAddress(network: PayNetwork, token: TokenSymbol) {
  if (network === "base") return token === "USDC" ? BASE_USDC : BASE_USDT;
  return token === "USDC" ? SOLANA_USDC : SOLANA_USDT;
}

export function tokenFromAsset(network: PayNetwork, asset: string): TokenSymbol {
  const value = network === "base" ? asset.toLowerCase() : asset;
  if (network === "base") return value === BASE_USDT.toLowerCase() ? "USDT" : "USDC";
  return value === SOLANA_USDT ? "USDT" : "USDC";
}

export function explorerUrl(network: PayNetwork, txHash: string) {
  return network === "base" ? `https://basescan.org/tx/${txHash}` : `https://solscan.io/tx/${txHash}`;
}

function proxyRpcUrl(path: "/api/rpc/base" | "/api/rpc/solana") {
  if (typeof window !== "undefined") return new URL(path, window.location.origin).href;
  return path;
}

export function solanaRpcUrl() {
  return proxyRpcUrl("/api/rpc/solana");
}

export function baseRpcUrl() {
  return proxyRpcUrl("/api/rpc/base");
}

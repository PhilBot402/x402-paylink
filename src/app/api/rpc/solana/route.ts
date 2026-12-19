import { NextRequest } from "next/server";
import { rpcProxy } from "@/lib/rpc-proxy";

const METHODS = new Set([
  "getLatestBlockhash",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenAccountsByOwner",
  "getTokenAccountBalance",
  "getBalance",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "getSlot",
  "getBlockHeight",
  "getEpochInfo",
]);

export const dynamic = "force-dynamic";

export function POST(request: NextRequest) {
  return rpcProxy(request, METHODS, process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com");
}

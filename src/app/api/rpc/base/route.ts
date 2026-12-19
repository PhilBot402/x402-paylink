import { NextRequest } from "next/server";
import { rpcProxy } from "@/lib/rpc-proxy";

const METHODS = new Set([
  "eth_chainId",
  "eth_call",
  "eth_blockNumber",
  "eth_getBalance",
  "eth_getTransactionCount",
  "eth_getTransactionReceipt",
  "eth_getCode",
  "eth_estimateGas",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
]);

export const dynamic = "force-dynamic";

export function POST(request: NextRequest) {
  return rpcProxy(request, METHODS, process.env.BASE_RPC_URL || "https://mainnet.base.org");
}

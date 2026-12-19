import { payRoute } from "@/lib/pay-route";

export const dynamic = "force-dynamic";
export const GET = payRoute("solana", "GET");
export const POST = payRoute("solana", "POST");

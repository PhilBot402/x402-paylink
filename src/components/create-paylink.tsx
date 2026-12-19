"use client";

import { useEffect, useMemo, useState } from "react";
import { isAddress } from "viem";
import QRCode from "qrcode";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { cn } from "@/lib/cn";
import type { TokenSymbol } from "@/lib/tokens";

function isSolanaAddress(value: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

function isAmount(value: string) {
  return /^\d+(\.\d{1,6})?$/.test(value) && Number(value) > 0;
}

export function CreatePaylink() {
  const [baseAddr, setBaseAddr] = useState("");
  const [solanaAddr, setSolanaAddr] = useState("");
  const [amount, setAmount] = useState("");
  const [usdc, setUsdc] = useState(true);
  const [usdt, setUsdt] = useState(true);
  const [label, setLabel] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const tokens = [usdc ? "USDC" : "", usdt ? "USDT" : ""].filter(Boolean) as TokenSymbol[];
  const baseOk = !baseAddr || isAddress(baseAddr);
  const solOk = !solanaAddr || isSolanaAddress(solanaAddr);
  const amountOk = !amount || isAmount(amount);
  const ready = Boolean((baseAddr && baseOk) || (solanaAddr && solOk)) && tokens.length > 0 && amountOk;

  const paylink = useMemo(() => {
    if (!ready || !origin) return "";
    const params = new URLSearchParams();
    if (baseAddr && baseOk) params.set("base", baseAddr);
    if (solanaAddr && solOk) params.set("solana", solanaAddr);
    if (amount) params.set("amount", amount);
    params.set("tokens", tokens.join(","));
    if (label) params.set("label", label);
    return `${origin}/pay?${params.toString()}`;
  }, [ready, origin, baseAddr, baseOk, solanaAddr, solOk, amount, tokens, label]);

  useEffect(() => {
    if (!paylink) {
      setQr("");
      return;
    }
    QRCode.toDataURL(paylink, { margin: 1, width: 280 }).then(setQr).catch(() => setQr(""));
  }, [paylink]);

  const agentNetwork = baseAddr && baseOk ? "base" : "solana";
  const agentAddress = agentNetwork === "base" ? baseAddr : solanaAddr;
  const agentBody = {
    amount: amount || "1.50",
    ...(tokens.length === 1 ? { token: tokens[0] } : {}),
    ...(label ? { memo: label } : {}),
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium text-base">x402 Paylink</p>
        <h1 className="text-2xl font-semibold tracking-tight">Create a paylink & QR</h1>
        <p className="text-sm text-muted">Non-custodial USDC and USDT on Base and Solana.</p>
      </header>

      <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <label className="grid gap-1.5 text-sm">
          Base address
          <input
            value={baseAddr}
            onChange={(e) => setBaseAddr(e.target.value.trim())}
            placeholder="0x..."
            className="rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-base"
          />
          {!baseOk && <span className="text-xs text-red-600">Enter a valid Base address</span>}
        </label>
        <label className="grid gap-1.5 text-sm">
          Solana address
          <input
            value={solanaAddr}
            onChange={(e) => setSolanaAddr(e.target.value.trim())}
            placeholder="Base58 address"
            className="rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-solana"
          />
          {!solOk && <span className="text-xs text-red-600">Enter a valid Solana address</span>}
        </label>
        <label className="grid gap-1.5 text-sm">
          Fixed USD amount
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.trim())}
            placeholder="Leave blank for custom amount"
            className="rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-zinc-400"
          />
          {!amountOk && <span className="text-xs text-red-600">Enter a positive USD amount with up to 6 decimals</span>}
        </label>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={usdc} onChange={(e) => setUsdc(e.target.checked)} />
            USDC
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={usdt} onChange={(e) => setUsdt(e.target.checked)} />
            USDT
          </label>
        </div>
        <label className="grid gap-1.5 text-sm">
          Label / memo
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Optional"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-zinc-400"
          />
        </label>
      </section>

      <section className="grid min-w-0 gap-4 overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">Paylink</h2>
          {paylink && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(paylink);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </button>
              <a
                href={paylink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-base px-2.5 py-1.5 text-xs text-white"
              >
                Open <ExternalLink size={14} />
              </a>
            </div>
          )}
        </div>
        <p className={cn("break-all font-mono text-xs", paylink ? "text-foreground" : "text-muted")}>
          {paylink ||
            (tokens.length === 0
              ? "Select USDC and/or USDT to generate a paylink."
              : "Add at least one valid address to generate a paylink.")}
        </p>
        {qr && (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <img src={qr} alt="Paylink QR code" className="h-44 w-44 rounded-xl border border-border bg-white p-2" />
            <a
              href={qr}
              download="x402-paylink.png"
              className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm"
            >
              <Download size={16} /> Download PNG
            </a>
          </div>
        )}
        {ready && agentAddress && (
          <details className="rounded-xl border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">Agent API</summary>
            <pre className="mt-3 max-w-full overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs text-muted">
              {`POST ${origin}/api/pay/${agentNetwork}/${agentAddress}\n${JSON.stringify(
                { ...agentBody, amount: amount || "<amount>" },
                null,
                2,
              )}`}
            </pre>
          </details>
        )}
      </section>
    </div>
  );
}

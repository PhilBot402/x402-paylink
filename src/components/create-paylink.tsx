"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { detectNetwork, encodeTargets, parseAmount, type PayTarget } from "@/lib/pay";
import type { PayNetwork, TokenSymbol } from "@/lib/tokens";
import { ChainIcon, TokenIcon } from "./icons";

const PRESETS = ["1", "5", "10", "25", "100"];

function shortAddr(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function CreatePaylink() {
  const [input, setInput] = useState("");
  const [recipients, setRecipients] = useState<PayTarget[]>([]);
  const [leaving, setLeaving] = useState<PayNetwork | null>(null);
  const [amount, setAmount] = useState("1");
  const [custom, setCustom] = useState(false);
  const [usdc, setUsdc] = useState(true);
  const [usdt, setUsdt] = useState(true);
  const [label, setLabel] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState<"link" | "required" | null>(null);
  const [origin, setOrigin] = useState("");
  const [required, setRequired] = useState("");
  const [showRequired, setShowRequired] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const detected = detectNetwork(input);
  const tokens = [usdc ? "USDC" : "", usdt ? "USDT" : ""].filter(Boolean) as TokenSymbol[];
  const decimalAmount = amount.replace(",", ".");
  const amountOk = Boolean(parseAmount(decimalAmount));
  const ready = recipients.length > 0 && tokens.length > 0 && amountOk;
  const targets = encodeTargets(recipients);

  const paylink = useMemo(() => {
    if (!ready || !origin) return "";
    const query = [`amount=${decimalAmount}`, `tokens=${tokens.join(",")}`];
    if (label) query.push(`label=${encodeURIComponent(label)}`);
    return `${origin}/pay/${targets}?${query.join("&")}`;
  }, [ready, origin, targets, decimalAmount, tokens, label]);

  useEffect(() => {
    setRequired("");
    setShowRequired(false);
    if (!paylink) {
      setQr("");
      return;
    }
    QRCode.toDataURL(paylink, { margin: 1, width: 320, color: { dark: "#09090b", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [paylink]);

  function addRecipient() {
    if (!detected) return;
    setRecipients((current) =>
      [...current.filter((item) => item.network !== detected), { network: detected, address: input }].sort(
        (a, b) => Number(a.network !== "base") - Number(b.network !== "base"),
      ),
    );
    setInput("");
  }

  function removeRecipient(network: PayNetwork) {
    setLeaving(network);
    window.setTimeout(() => {
      setRecipients((current) => current.filter((item) => item.network !== network));
      setLeaving(null);
    }, 160);
  }

  async function copy(value: string, kind: "link" | "required") {
    await navigator.clipboard.writeText(value);
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1200);
  }

  async function probeRequired() {
    const response = await fetch(paylink, { headers: { Accept: "application/json" } });
    const header = response.headers.get("PAYMENT-REQUIRED");
    if (!header) return;
    setRequired(JSON.stringify(JSON.parse(atob(header)), null, 2));
    setShowRequired(true);
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-2">
        <span className="flex items-center gap-1.5">
          <ChainIcon network="base" className="h-5 w-5" />
          <ChainIcon network="solana" className="h-5 w-5" />
        </span>
        <h1 className="text-lg font-semibold tracking-tight">x402 Paylink</h1>
      </header>

      <div className={cn("grid min-w-0 gap-4", paylink && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
        <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-4">
          <div className="flex min-w-0 gap-2">
            <div
              className={cn(
                "flex min-w-0 flex-1 items-center rounded-xl border border-border bg-background focus-within:border-blue-500",
                input && !detected ? "border-red-500/70" : "",
              )}
            >
              {detected ? (
                <span className="pl-3">
                  <ChainIcon network={detected} />
                </span>
              ) : null}
              <input
                value={input}
                onChange={(e) => setInput(e.target.value.trim())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addRecipient();
                }}
                placeholder="Base or Solana address"
                className="min-w-0 flex-1 bg-transparent px-3 py-2.5 font-mono text-sm outline-none"
              />
            </div>
            <button
              type="button"
              onClick={addRecipient}
              disabled={!detected}
              aria-label="Add recipient"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white disabled:opacity-30"
            >
              <Plus size={18} />
            </button>
          </div>

          {recipients.length > 0 && (
            <ul className="grid gap-2">
              {recipients.map((item) => (
                <li
                  key={item.network}
                  className={cn(
                    "chip-in flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 transition-all duration-150",
                    leaving === item.network ? "translate-y-1 opacity-0" : "opacity-100",
                  )}
                >
                  <ChainIcon network={item.network} />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{shortAddr(item.address)}</span>
                  <button
                    type="button"
                    onClick={() => removeRecipient(item.network)}
                    aria-label="Remove recipient"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-zinc-800 hover:text-foreground"
                  >
                    <Minus size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-2 gap-2">
            {(["USDC", "USDT"] as const).map((token) => {
              const checked = token === "USDC" ? usdc : usdt;
              return (
                <label
                  key={token}
                  className={cn(
                    "flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm",
                    checked
                      ? "border-blue-500 bg-blue-500/15 text-white"
                      : "border-border bg-background text-muted",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => (token === "USDC" ? setUsdc(e.target.checked) : setUsdt(e.target.checked))}
                    className="sr-only"
                  />
                  <TokenIcon token={token} />
                  {token}
                  {checked ? (
                    <span className="ml-auto inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white">
                      <Check size={12} />
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setCustom(false);
                  setAmount(preset);
                }}
                className={cn(
                  "h-11 rounded-xl border text-sm",
                  !custom && amount === preset
                    ? "border-blue-500 bg-blue-600 font-medium text-white"
                    : "border-border bg-background text-muted",
                )}
              >
                ${preset}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCustom(true)}
              className={cn(
                "h-11 rounded-xl border text-sm",
                custom
                  ? "border-blue-500 bg-blue-600 font-medium text-white"
                  : "border-border bg-background text-muted",
              )}
            >
              Custom
            </button>
          </div>

          {custom && (
            <input
              type="text"
              value={amount}
              onChange={(e) => setAmount(e.target.value.trim())}
              placeholder="0.00"
              inputMode="decimal"
              className={cn(
                "min-w-0 w-full rounded-xl border border-border bg-background px-3 py-2.5 font-mono text-sm outline-none focus:border-blue-500",
                !amountOk ? "border-red-500/70" : "",
              )}
            />
          )}

          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label"
            className="min-w-0 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-blue-500"
          />
        </section>

        {paylink && (
          <section className="grid min-w-0 content-start gap-4 overflow-hidden rounded-2xl border border-border bg-card p-4">
            <div className="flex min-h-56 items-center justify-center rounded-xl bg-white p-3">
              {qr ? <img src={qr} alt="Paylink QR" className="h-52 w-52" /> : <div className="h-52 w-52" />}
            </div>
            <div className="flex items-start gap-2">
              <a
                href={paylink}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 break-all font-mono text-xs text-blue-400 underline underline-offset-4 hover:text-blue-300"
              >
                {paylink} ↗
              </a>
              <button
                type="button"
                onClick={() => copy(paylink, "link")}
                aria-label="Copy paylink"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border"
              >
                {copied === "link" ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={qr || undefined}
                download="x402-paylink.png"
                aria-label="Download QR"
                className={cn(
                  "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border",
                  !qr ? "pointer-events-none opacity-30" : "",
                )}
              >
                <Download size={16} />
              </a>
              <button
                type="button"
                onClick={probeRequired}
                className="inline-flex h-10 items-center rounded-xl border border-border px-3 text-xs"
              >
                402 PaymentRequired
              </button>
            </div>
            {showRequired && required && (
              <div className="grid gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => copy(required, "required")}
                    aria-label="Copy 402 JSON"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border"
                  >
                    {copied === "required" ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRequired(false)}
                    className="inline-flex h-8 items-center rounded-lg border border-border px-2 text-xs text-muted"
                  >
                    Hide
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto rounded-xl bg-zinc-950 p-3 font-mono text-[11px] leading-5 text-zinc-200">
                  {required}
                </pre>
              </div>
            )}
          </section>
        )}
      </div>

      <footer className="mt-auto flex justify-center pt-4">
        <span className="rounded-full border border-border px-3 py-1 text-[11px] text-muted">Powered by x402</span>
      </footer>
    </div>
  );
}

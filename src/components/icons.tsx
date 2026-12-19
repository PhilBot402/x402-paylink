import { cn } from "@/lib/cn";

export function BaseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#0052FF" />
      <path
        fill="#fff"
        d="M12.1 18.4c3.5 0 6.3-2.8 6.3-6.3S15.6 5.8 12.1 5.8c-3.2 0-5.9 2.4-6.3 5.5h8.3v1.6H5.8c.4 3.1 3.1 5.5 6.3 5.5Z"
      />
    </svg>
  );
}

export function SolanaIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} aria-hidden>
      <defs>
        <linearGradient id="sol-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9945FF" />
          <stop offset="100%" stopColor="#14F195" />
        </linearGradient>
      </defs>
      <path fill="url(#sol-g)" d="M5.2 16.6c.2-.2.4-.3.7-.3h13.3c.5 0 .7.6.4.9l-2.1 2.1c-.2.2-.4.3-.7.3H3.5c-.5 0-.7-.6-.4-.9l2.1-2.1Z" />
      <path fill="url(#sol-g)" d="M5.2 4.7c.2-.2.5-.3.7-.3h13.3c.5 0 .7.6.4.9L17.5 7.4c-.2.2-.4.3-.7.3H3.5c-.5 0-.7-.6-.4-.9L5.2 4.7Z" />
      <path fill="url(#sol-g)" d="M18.8 10.6c-.2-.2-.4-.3-.7-.3H4.8c-.5 0-.7.6-.4.9l2.1 2.1c.2.2.4.3.7.3h13.3c.5 0 .7-.6.4-.9l-2.1-2.1Z" />
    </svg>
  );
}

export function UsdcIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#2775CA" />
      <path
        fill="#fff"
        d="M12.7 17.6v1.1h-1.4v-1.1c-1.8-.2-3-1.2-3.1-2.7h1.6c.1.8.8 1.3 2.1 1.3 1.2 0 1.9-.5 1.9-1.2 0-.6-.4-1-1.8-1.3l-1.1-.2c-2-.4-2.9-1.3-2.9-2.8 0-1.5 1.1-2.5 2.9-2.7V6.8h1.4V8c1.6.2 2.7 1.2 2.8 2.6h-1.6c-.1-.7-.7-1.2-1.8-1.2-1.1 0-1.7.5-1.7 1.2 0 .6.4.9 1.7 1.2l1.1.2c2.1.4 3 1.3 3 2.9 0 1.5-1.1 2.5-3.1 2.7Z"
      />
    </svg>
  );
}

export function UsdtIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-4 w-4", className)} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#26A17B" />
      <path fill="#fff" d="M13.1 12.7v4.6h-2.2v-4.6c-2.6-.1-4.5-.6-4.5-1.2s1.9-1.1 4.5-1.2V8.6H7.2V6.8h9.6v1.8h-3.7v1.7c2.6.1 4.5.6 4.5 1.2s-1.9 1.1-4.5 1.2Zm-1.1-.8c2.2 0 3.9-.3 3.9-.6s-1.7-.6-3.9-.6-3.9.3-3.9.6 1.7.6 3.9.6Z" />
    </svg>
  );
}

export function ChainIcon({ network, className }: { network: "base" | "solana"; className?: string }) {
  return network === "base" ? <BaseIcon className={className} /> : <SolanaIcon className={className} />;
}

export function TokenIcon({ token, className }: { token: "USDC" | "USDT"; className?: string }) {
  return token === "USDC" ? <UsdcIcon className={className} /> : <UsdtIcon className={className} />;
}

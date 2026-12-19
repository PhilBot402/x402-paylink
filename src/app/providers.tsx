"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http, injected } from "wagmi";
import { base } from "wagmi/chains";
import { baseRpcUrl } from "@/lib/tokens";

const config = createConfig({
  chains: [base],
  connectors: [injected()],
  transports: { [base.id]: http(baseRpcUrl()) },
  ssr: true,
});

const queryClient = new QueryClient();

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { isAddress, erc20Abi, formatUnits } from "viem";
import {
  useConnect,
  useConnection,
  useConnectors,
  usePublicClient,
  useReadContract,
  useSwitchChain,
  useWalletClient,
} from "wagmi";
import { useConnect as useSolanaConnect, useWallets, type UiWallet, type UiWalletAccount } from "@wallet-standard/react";
import { address, createSolanaRpc } from "@solana/kit";
import { wrapFetchWithPayment } from "@x402/fetch";
import { x402Client } from "@x402/core/client";
import { ExactEvmScheme, createPermit2ApprovalTx, getPermit2AllowanceReadParams, toClientEvmSigner } from "@x402/evm";
import { ExactSvmScheme } from "@x402/svm";
import { decodePaymentResponseHeader } from "@x402/core/http";
import { cn } from "@/lib/cn";
import { isSolanaWallet, solanaSigner } from "@/lib/solana-wallet";
import {
  BASE_NETWORK,
  SOLANA_NETWORK,
  baseRpcUrl,
  explorerUrl,
  solanaRpcUrl,
  tokenAddress,
  type PayNetwork,
  type TokenSymbol,
} from "@/lib/tokens";

type Receipt = {
  ok: true;
  txHash: string;
  network: string;
  token: string;
  amount: string;
  payTo: string;
  explorerUrl: string;
  memo: string;
};

function isAmount(value: string) {
  return /^\d+(\.\d{1,6})?$/.test(value) && Number(value) > 0;
}

function parseTokens(value: string | null): TokenSymbol[] {
  const tokens = (value || "USDC,USDT")
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter((item): item is TokenSymbol => item === "USDC" || item === "USDT");
  return tokens.length ? tokens : ["USDC", "USDT"];
}

export function PayForm() {
  const search = useSearchParams();
  const baseAddr = search.get("base") || "";
  const solanaAddr = search.get("solana") || "";
  const fixedAmount = search.get("amount") || "";
  const label = search.get("label") || search.get("memo") || "";
  const tokens = parseTokens(search.get("tokens"));
  const networks = [
    baseAddr && isAddress(baseAddr) ? "base" : null,
    solanaAddr && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(solanaAddr) ? "solana" : null,
  ].filter(Boolean) as PayNetwork[];

  const [network, setNetwork] = useState<PayNetwork>(networks[0] || "base");
  const [token, setToken] = useState<TokenSymbol>(tokens[0] || "USDC");
  const [amount, setAmount] = useState(isAmount(fixedAmount) ? fixedAmount : "");
  const [status, setStatus] = useState<"idle" | "signing" | "settling" | "settled" | "error">("idle");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [solBalance, setSolBalance] = useState("");
  const [walletName, setWalletName] = useState("");
  const [solAccount, setSolAccount] = useState<UiWalletAccount | null>(null);

  const { address: evmAddress, isConnected, chainId } = useConnection();
  const connectors = useConnectors();
  const { connectAsync } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { data: walletClient } = useWalletClient();
  const publicClient = usePublicClient();
  const wallets = useWallets().filter(isSolanaWallet);
  const selectedWallet = wallets.find((wallet) => wallet.name === walletName) || wallets[0];

  const payTo = network === "base" ? baseAddr : solanaAddr;
  const endpoint = `/api/pay/${network}/${payTo}`;

  const { data: evmBalance } = useReadContract({
    address: tokenAddress("base", token) as `0x${string}`,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: evmAddress ? [evmAddress] : undefined,
    query: { enabled: network === "base" && Boolean(evmAddress) },
  });

  useEffect(() => {
    if (networks[0] && !networks.includes(network)) setNetwork(networks[0]);
  }, [network, networks]);

  useEffect(() => {
    if (!tokens.includes(token)) setToken(tokens[0]);
  }, [token, tokens]);

  useEffect(() => {
    if (network !== "solana" || !solAccount) {
      setSolBalance("");
      return;
    }
    const rpc = createSolanaRpc(solanaRpcUrl());
    rpc
      .getTokenAccountsByOwner(
        address(solAccount.address),
        { mint: address(tokenAddress("solana", token)) },
        { encoding: "jsonParsed" },
      )
      .send()
      .then((result) => {
        const total = result.value.reduce(
          (sum, item) => sum + BigInt(item.account.data.parsed.info.tokenAmount.amount),
          0n,
        );
        setSolBalance(formatUnits(total, 6));
      })
      .catch(() => setSolBalance(""));
  }, [network, solAccount, token]);

  const curl = useMemo(() => {
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    const body = JSON.stringify({ amount: amount || "1.50", token, ...(label ? { memo: label } : {}) });
    return `curl -X POST ${origin}${endpoint} -H 'content-type: application/json' -d '${body}'`;
  }, [amount, endpoint, label, token]);

  async function connectBase() {
    const connector = connectors[0];
    if (!connector) throw new Error("No EVM wallet found");
    await connectAsync({ connector, chainId: 8453 });
  }

  async function pay() {
    setError("");
    setReceipt(null);
    if (!isAmount(amount)) {
      setError("Enter a positive USD amount with up to 6 decimals");
      return;
    }
    try {
      setStatus("signing");
      const client = new x402Client().setSpendControls(false);
      if (network === "base") {
        if (!walletClient || !publicClient || !evmAddress) throw new Error("Connect a Base wallet");
        if (chainId !== 8453) await switchChainAsync({ chainId: 8453 });
        if (token === "USDT") {
          const allowance = (await publicClient.readContract(
            getPermit2AllowanceReadParams({
              tokenAddress: tokenAddress("base", "USDT") as `0x${string}`,
              ownerAddress: evmAddress,
            }),
          )) as bigint;
          if (allowance < BigInt(Math.round(Number(amount) * 1_000_000))) {
            const tx = createPermit2ApprovalTx(tokenAddress("base", "USDT") as `0x${string}`);
            const hash = await walletClient.sendTransaction({ to: tx.to, data: tx.data, chain: walletClient.chain });
            await publicClient.waitForTransactionReceipt({ hash });
          }
        }
        const signer = toClientEvmSigner(
          {
            address: evmAddress,
            signTypedData: (message) =>
              walletClient.signTypedData({
                domain: message.domain,
                types: message.types,
                primaryType: message.primaryType,
                message: message.message,
              } as Parameters<typeof walletClient.signTypedData>[0]),
          },
          publicClient,
        );
        client.register(BASE_NETWORK, new ExactEvmScheme(signer, { rpcUrl: baseRpcUrl() }));
      } else {
        if (!selectedWallet || !solAccount) throw new Error("Connect a Solana wallet");
        client.register(
          SOLANA_NETWORK,
          new ExactSvmScheme(solanaSigner(selectedWallet, solAccount), {
            rpcUrl: solanaRpcUrl(),
            transactionVersions: [0],
          }),
        );
      }
      const fetchPay = wrapFetchWithPayment(fetch, client);
      setStatus("settling");
      const response = await fetchPay(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount, token, ...(label ? { memo: label } : {}) }),
      });
      const body = (await response.json()) as Receipt & { error?: string };
      if (!response.ok) throw new Error(body.error || `Payment failed (${response.status})`);
      const header = response.headers.get("PAYMENT-RESPONSE");
      const settle = header ? decodePaymentResponseHeader(header) : null;
      setReceipt({
        ...body,
        txHash: body.txHash || settle?.transaction || "",
        explorerUrl: body.explorerUrl || explorerUrl(network, body.txHash || settle?.transaction || ""),
      });
      setStatus("settled");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Payment failed");
    }
  }

  if (!networks.length) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-2 px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Pay</h1>
        <p className="text-sm text-muted">This paylink is missing a valid Base or Solana address.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium text-base">x402 Paylink</p>
        <h1 className="text-2xl font-semibold tracking-tight">{label || "Pay"}</h1>
        <p className="break-all font-mono text-xs text-muted">{payTo}</p>
      </header>

      <section className="grid gap-4 rounded-2xl border border-border bg-card p-4">
        {networks.length > 1 && (
          <div className="grid grid-cols-2 gap-2">
            {networks.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setNetwork(item);
                  setError("");
                }}
                className={cn(
                  "rounded-lg border px-3 py-2 text-sm capitalize",
                  network === item
                    ? item === "base"
                      ? "border-base bg-base text-white"
                      : "border-solana bg-solana text-zinc-950"
                    : "border-border",
                )}
              >
                {item}
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          {tokens.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setToken(item);
                setError("");
              }}
              className={cn(
                "rounded-lg border px-3 py-2 text-sm",
                token === item ? "border-zinc-900 bg-zinc-900 text-white" : "border-border",
              )}
            >
              {item}
            </button>
          ))}
        </div>
        <label className="grid gap-1.5 text-sm">
          Amount (USD)
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.trim())}
            disabled={isAmount(fixedAmount)}
            className="rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none disabled:text-muted"
          />
        </label>

        {network === "base" ? (
          <div className="grid gap-2">
            {isConnected ? (
              <p className="font-mono text-xs">
                {evmAddress}
                {evmBalance !== undefined ? ` · ${formatUnits(evmBalance, 6)} ${token}` : ""}
              </p>
            ) : (
              <button
                type="button"
                onClick={() =>
                  connectBase().catch(() => setError("No Base wallet found. Install a browser wallet and try again."))
                }
                className="rounded-lg bg-base px-3 py-2 text-sm text-white"
              >
                Connect Base wallet
              </button>
            )}
          </div>
        ) : (
          <SolanaConnect
            wallets={wallets}
            selected={selectedWallet}
            account={solAccount}
            balance={solBalance}
            token={token}
            onWallet={setWalletName}
            onAccount={setSolAccount}
          />
        )}

        <button
          type="button"
          onClick={pay}
          disabled={status === "signing" || status === "settling"}
          className={cn(
            "rounded-lg px-3 py-2.5 text-sm text-white disabled:opacity-60",
            network === "base" ? "bg-base" : "bg-emerald-600",
          )}
        >
          {status === "signing" ? "Signing…" : status === "settling" ? "Settling…" : `Pay ${isAmount(amount) ? amount : ""} ${token}`}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {receipt && (
          <div className="rounded-xl border border-border p-3 text-sm">
            <p className="font-medium">Settled</p>
            <a href={receipt.explorerUrl} target="_blank" rel="noreferrer" className="break-all font-mono text-xs text-base">
              {receipt.txHash}
            </a>
          </div>
        )}
      </section>

      <details className="rounded-2xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Pay via Agent API</summary>
        <pre className="mt-3 max-w-full overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs text-muted">{curl}</pre>
      </details>
    </div>
  );
}

function SolanaConnect({
  wallets,
  selected,
  account,
  balance,
  token,
  onWallet,
  onAccount,
}: {
  wallets: readonly UiWallet[];
  selected?: UiWallet;
  account: UiWalletAccount | null;
  balance: string;
  token: TokenSymbol;
  onWallet: (name: string) => void;
  onAccount: (account: UiWalletAccount | null) => void;
}) {
  if (!selected) return <p className="text-sm text-muted">No Solana wallet detected.</p>;
  return (
    <SolanaConnectButton
      wallets={wallets}
      selected={selected}
      account={account}
      balance={balance}
      token={token}
      onWallet={onWallet}
      onAccount={onAccount}
    />
  );
}

function SolanaConnectButton({
  wallets,
  selected,
  account,
  balance,
  token,
  onWallet,
  onAccount,
}: {
  wallets: readonly UiWallet[];
  selected: UiWallet;
  account: UiWalletAccount | null;
  balance: string;
  token: TokenSymbol;
  onWallet: (name: string) => void;
  onAccount: (account: UiWalletAccount | null) => void;
}) {
  const [connecting, connect] = useSolanaConnect(selected);
  const connected = account || selected.accounts[0] || null;
  return (
    <div className="grid gap-2">
      {wallets.length > 1 && (
        <select
          value={selected.name}
          onChange={(e) => {
            onWallet(e.target.value);
            onAccount(null);
          }}
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
        >
          {wallets.map((wallet) => (
            <option key={wallet.name}>{wallet.name}</option>
          ))}
        </select>
      )}
      {connected ? (
        <p className="font-mono text-xs">
          {connected.address}
          {balance ? ` · ${balance} ${token}` : ""}
        </p>
      ) : (
        <button
          type="button"
          disabled={connecting}
          onClick={() => connect().then((accounts) => onAccount(accounts[0] || null))}
          className="rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white"
        >
          {connecting ? "Connecting…" : `Connect ${selected.name}`}
        </button>
      )}
    </div>
  );
}

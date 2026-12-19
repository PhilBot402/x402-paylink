"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { erc20Abi, formatUnits } from "viem";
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
import { detectNetwork, encodeTargets, parseAmount, parseTargets, type PayTarget } from "@/lib/pay";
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
import { ChainIcon, TokenIcon } from "./icons";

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

function parseTokens(value: string | null): TokenSymbol[] {
  const tokens = (value || "USDC,USDT")
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter((item): item is TokenSymbol => item === "USDC" || item === "USDT");
  return tokens.length ? tokens : ["USDC", "USDT"];
}

function targetsFromSearch(search: URLSearchParams, pathTargets = ""): PayTarget[] {
  const to = pathTargets || search.get("to");
  if (to) {
    const parsed = parseTargets(to);
    return "error" in parsed ? [] : parsed;
  }
  const targets: PayTarget[] = [];
  const baseAddr = search.get("base") || "";
  const solanaAddr = search.get("solana") || "";
  if (detectNetwork(baseAddr) === "base") targets.push({ network: "base", address: baseAddr });
  if (detectNetwork(solanaAddr) === "solana") targets.push({ network: "solana", address: solanaAddr });
  return targets;
}

function shortAddr(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function PayForm() {
  const search = useSearchParams();
  const params = useParams<{ targets?: string }>();
  const recipients = targetsFromSearch(search, typeof params.targets === "string" ? params.targets : "");
  const networks = recipients.map((item) => item.network);
  const fixedAmount = search.get("amount") || "";
  const label = search.get("label") || search.get("memo") || "";
  const tokens = parseTokens(search.get("tokens"));

  const [network, setNetwork] = useState<PayNetwork>(networks[0] || "base");
  const [token, setToken] = useState<TokenSymbol>(tokens[0] || "USDC");
  const [amount, setAmount] = useState(parseAmount(fixedAmount) ? fixedAmount : "");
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

  const endpoint = `/api/pay/${encodeTargets(recipients)}`;
  const amountLocked = Boolean(parseAmount(fixedAmount));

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

  async function connectBase() {
    const connector = connectors[0];
    if (!connector) throw new Error("No EVM wallet found");
    await connectAsync({ connector, chainId: 8453 });
  }

  async function pay() {
    setError("");
    setReceipt(null);
    if (!parseAmount(amount)) {
      setError("Enter an amount");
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
      <div className="mx-auto flex w-full max-w-md flex-col gap-2 px-4 py-16 text-center">
        <p className="text-sm text-muted">Invalid paylink</p>
      </div>
    );
  }

  const connected = network === "base" ? isConnected : Boolean(solAccount || selectedWallet?.accounts[0]);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-10">
      <header className="flex items-center justify-between gap-3">
        <span className="flex -space-x-1">
          {recipients.map((item) => (
            <ChainIcon key={item.network} network={item.network} className="h-5 w-5" />
          ))}
        </span>
        {label && <p className="truncate text-sm text-muted">{label}</p>}
      </header>

      <section className="grid gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap gap-2">
          {recipients.map((item) => (
            <span
              key={item.network}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 font-mono text-xs"
            >
              <ChainIcon network={item.network} className="h-3.5 w-3.5" />
              {shortAddr(item.address)}
            </span>
          ))}
        </div>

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
                  "inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm",
                  network === item ? "border-zinc-500 bg-zinc-800" : "border-border text-muted",
                )}
              >
                <ChainIcon network={item} />
                {item === "base" ? "Base" : "Solana"}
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
                "inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm",
                token === item ? "border-zinc-500 bg-zinc-800" : "border-border text-muted",
              )}
            >
              <TokenIcon token={item} />
              {item}
            </button>
          ))}
        </div>

        <div className="py-2 text-center">
          {amountLocked ? (
            <p className="font-mono text-4xl tracking-tight">${fixedAmount}</p>
          ) : (
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value.trim())}
              placeholder="0.00"
              inputMode="decimal"
              className="w-full bg-transparent text-center font-mono text-4xl tracking-tight outline-none placeholder:text-zinc-700"
            />
          )}
        </div>

        {network === "base" ? (
          isConnected ? (
            <p className="truncate text-center font-mono text-xs text-muted">
              {evmAddress}
              {evmBalance !== undefined ? ` · ${formatUnits(evmBalance, 6)} ${token}` : ""}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => connectBase().catch(() => setError("No Base wallet found"))}
              className="rounded-xl bg-base px-3 py-2.5 text-sm text-white"
            >
              Connect
            </button>
          )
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
          disabled={!connected || status === "signing" || status === "settling"}
          className={cn(
            "rounded-xl px-3 py-3 text-sm font-medium text-white disabled:opacity-40",
            network === "base" ? "bg-base" : "bg-emerald-500 text-zinc-950",
          )}
        >
          {status === "signing" ? "Signing…" : status === "settling" ? "Settling…" : "Pay"}
        </button>
        {error && <p className="text-center text-sm text-red-400">{error}</p>}
        {receipt && (
          <div className="grid gap-1 rounded-xl border border-border bg-background p-3 text-center">
            <p className="text-sm">Settled</p>
            <a href={receipt.explorerUrl} target="_blank" rel="noreferrer" className="break-all font-mono text-xs text-base">
              {receipt.txHash}
            </a>
          </div>
        )}
      </section>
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
  if (!selected) return <p className="text-center text-sm text-muted">No Solana wallet</p>;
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
          className="rounded-xl border border-border bg-background px-3 py-2 text-sm"
        >
          {wallets.map((wallet) => (
            <option key={wallet.name}>{wallet.name}</option>
          ))}
        </select>
      )}
      {connected ? (
        <p className="truncate text-center font-mono text-xs text-muted">
          {connected.address}
          {balance ? ` · ${balance} ${token}` : ""}
        </p>
      ) : (
        <button
          type="button"
          disabled={connecting}
          onClick={() => connect().then((accounts) => onAccount(accounts[0] || null))}
          className="rounded-xl bg-emerald-500 px-3 py-2.5 text-sm text-zinc-950"
        >
          {connecting ? "Connecting…" : "Connect"}
        </button>
      )}
    </div>
  );
}

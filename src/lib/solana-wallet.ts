import { getWallets } from "@wallet-standard/app";
import {
  address,
  getTransactionDecoder,
  getTransactionEncoder,
  type Transaction,
  type TransactionPartialSigner,
} from "@solana/kit";
import type { UiWallet, UiWalletAccount } from "@wallet-standard/react";

type SignTransactionFeature = {
  signTransaction: (
    ...inputs: { account: unknown; transaction: Uint8Array; chain?: string }[]
  ) => Promise<{ signedTransaction: Uint8Array }[]>;
};

export function solanaSigner(wallet: UiWallet, account: UiWalletAccount): TransactionPartialSigner {
  const standard = getWallets()
    .get()
    .find((item) => item.name === wallet.name);
  const standardAccount = standard?.accounts.find((item) => item.address === account.address);
  const feature = (standard?.features["solana:signTransaction"] ||
    standard?.features["experimental:signTransaction"]) as SignTransactionFeature | undefined;
  if (!standard || !standardAccount || !feature) {
    throw new Error("Connected wallet cannot sign Solana transactions");
  }
  return {
    address: address(account.address),
    async signTransactions(transactions) {
      const encoder = getTransactionEncoder();
      const decoder = getTransactionDecoder();
      const signed = [];
      for (const transaction of transactions) {
        const [output] = await feature.signTransaction({
          account: standardAccount,
          transaction: new Uint8Array(encoder.encode(transaction as Transaction)),
          chain: "solana:mainnet",
        });
        signed.push(decoder.decode(output.signedTransaction).signatures);
      }
      return signed as Awaited<ReturnType<TransactionPartialSigner["signTransactions"]>>;
    },
  };
}

export function isSolanaWallet(wallet: UiWallet) {
  return wallet.chains.some((chain) => chain.startsWith("solana:"));
}

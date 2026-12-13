import { classifyWalletError } from "./wallet-errors";

export { classifyWalletError };

export type WalletInfo = { address: string; lovelace: string; networkId: number };

/** Thrown only when the user closes or declines the Lace signing pop-up. */
export class SignatureCancelledError extends Error {
  constructor() {
    super("You cancelled the signature.");
    this.name = "SignatureCancelledError";
  }
}

export class LaceNotInstalledError extends Error {
  constructor() {
    super("Lace is not installed");
    this.name = "LaceNotInstalledError";
  }
}

// Mesh touches `window`, so it is only imported inside these client-side calls.
async function enableLace() {
  const { BrowserWallet } = await import("@meshsdk/core");
  if (!BrowserWallet.getInstalledWallets().some((w) => w.id === "lace")) throw new LaceNotInstalledError();
  return BrowserWallet.enable("lace");
}

export async function connectLace(): Promise<WalletInfo> {
  const wallet = await enableLace();
  const [networkId, address, lovelace] = await Promise.all([
    wallet.getNetworkId(),
    wallet.getChangeAddress(),
    wallet.getLovelace(),
  ]);
  return { address, lovelace, networkId };
}

/** Convert a decimal ADA string (up to 6 decimals) to lovelace without floats. */
export function adaToLovelace(ada: string): string {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(ada.trim());
  if (!match) throw new Error("Enter an ADA amount with up to 6 decimals");
  const lovelace = BigInt(match[1]) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
  if (lovelace <= 0n) throw new Error("Amount must be positive");
  return lovelace.toString();
}

export async function sendTestAda(to: string, ada: string): Promise<string> {
  const lovelace = adaToLovelace(ada);
  const wallet = await enableLace();
  // CIP-30 reports 0 for every testnet (Preprod, Preview, SanchoNet); Preprod cannot be told apart here.
  if ((await wallet.getNetworkId()) !== 0) throw new Error("Switch Lace to Preprod");
  const [utxos, changeAddress, response] = await Promise.all([
    wallet.getUtxos(),
    wallet.getChangeAddress(),
    fetch("/api/protocol-parameters", { cache: "no-store" }),
  ]);
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body?.message === "string" ? body.message : "Could not load protocol parameters");
  const { buildPreprodTransfer } = await import("./preprod-transfer");
  const unsigned = await buildPreprodTransfer({
    utxos,
    changeAddress,
    recipientAddress: to.trim(),
    lovelace,
    protocolParameters: body,
  });
  let signed: string;
  try {
    signed = await wallet.signTx(unsigned, false);
  } catch (e) {
    if (classifyWalletError(e, "sign") === "cancelled") throw new SignatureCancelledError();
    throw e;
  }
  return wallet.submitTx(signed);
}

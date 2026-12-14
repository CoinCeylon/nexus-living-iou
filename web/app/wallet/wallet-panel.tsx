"use client";

import { useEffect, useRef, useState } from "react";
import type { TxStatus } from "../../lib/transfer-flow";
import { adaToLovelace, connectLace, LaceNotInstalledError, sendTestAda, SignatureCancelledError, type WalletInfo } from "../../lib/wallet";

type Connection =
  | { kind: "disconnected" }
  | { kind: "connecting" }
  | { kind: "not-installed" }
  | { kind: "wrong-network" }
  | { kind: "error"; message: string }
  | { kind: "connected"; wallet: WalletInfo };

const shorten = (address: string) => (address.length > 20 ? `${address.slice(0, 13)}…${address.slice(-4)}` : address);

function formatAda(lovelace: string) {
  const value = BigInt(lovelace);
  const whole = (value / 1_000_000n).toLocaleString("en-US");
  const fraction = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

export function WalletPanel() {
  const [connection, setConnection] = useState<Connection>({ kind: "disconnected" });
  const [recipient, setRecipient] = useState("");
  const [ada, setAda] = useState("2");
  const [status, setStatus] = useState<TxStatus>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function connect() {
    setConnection({ kind: "connecting" });
    try {
      const wallet = await connectLace();
      setConnection(wallet.networkId === 0 ? { kind: "connected", wallet } : { kind: "wrong-network" });
    } catch (error) {
      if (error instanceof LaceNotInstalledError) setConnection({ kind: "not-installed" });
      else setConnection({ kind: "error", message: error instanceof Error ? error.message : "Could not connect to Lace." });
    }
  }

  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1500);
  }

  async function send() {
    setFormError(null);
    const to = recipient.trim();
    if (!to.startsWith("addr_test1")) return setFormError("Recipient must be a Preprod address starting with addr_test1.");
    try { adaToLovelace(ada); } catch (error) { return setFormError(error instanceof Error ? error.message : "Invalid amount."); }
    setStatus({ kind: "awaiting-signature" });
    try {
      const txHash = await sendTestAda(to, ada);
      setStatus({ kind: "submitted", txHash });
    } catch (error) {
      if (error instanceof SignatureCancelledError) setStatus({ kind: "cancelled" });
      else {
        const info = (error as { info?: unknown } | null)?.info;
        setStatus({ kind: "rejected", reason: error instanceof Error ? error.message : typeof info === "string" ? info : "The transaction could not be sent." });
      }
    }
  }

  const sending = status.kind === "awaiting-signature";

  return (
    <>
      {connection.kind === "not-installed" && (
        <div className="banner banner-warning" role="alert">
          Lace wallet was not found in this browser. Install it from <a href="https://www.lace.io" target="_blank" rel="noreferrer">lace.io</a>, then reload.
        </div>
      )}
      {connection.kind === "wrong-network" && <div className="banner banner-danger" role="alert">Switch Lace to Preprod, then connect again.</div>}
      {connection.kind === "error" && <div className="banner banner-danger" role="alert">{connection.message}</div>}

      {connection.kind !== "connected" && (
        <section className="card">
          <p className="stat-label">Lace wallet</p>
          <h2>Connect your wallet</h2>
          <p className="muted">Living IOU only reads your address and balance, and asks Lace to sign each transfer.</p>
          <button className="btn-primary" onClick={connect} disabled={connection.kind === "connecting"}>
            {connection.kind === "connecting" ? "Connecting…" : "Connect Lace"}
          </button>
        </section>
      )}

      {connection.kind === "connected" && (
        <>
          <section className="hero-card">
            <p className="stat-label">Testnet balance</p>
            <p className="stat-value">{formatAda(connection.wallet.lovelace)} <span className="unit">ADA</span></p>
            <p className="hero-address">
              <span className="mono" title={connection.wallet.address}>{shorten(connection.wallet.address)}</span>
              <button className="btn-ghost" onClick={() => copy(connection.wallet.address)}>{copied ? "Copied" : "Copy"}</button>
            </p>
            <span className="badge badge-success">Connected · Testnet</span>
          </section>

          <section className="card">
            <p className="stat-label">Test transfer</p>
            <h2>Send test ADA</h2>
            <label htmlFor="recipient">Recipient address (wallet B)</label>
            <input id="recipient" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="addr_test1…" spellCheck={false} autoComplete="off" />
            <label htmlFor="ada">Amount (ADA)</label>
            <input id="ada" value={ada} onChange={(e) => setAda(e.target.value)} inputMode="decimal" />
            {formError && <div className="banner banner-danger" role="alert">{formError}</div>}
            <p><button className="btn-primary" onClick={send} disabled={sending} aria-busy={sending}>{sending ? "Sending…" : "Send test ADA"}</button></p>

            <div aria-live="polite">
              {status.kind === "awaiting-signature" && <div className="banner banner-info">Waiting for your approval in Lace…</div>}
              {status.kind === "cancelled" && <div className="banner banner-warning">You cancelled the signature.</div>}
              {status.kind === "rejected" && <div className="banner banner-danger">Couldn’t send: {status.reason}</div>}
              {status.kind === "submitted" && (
                <div className="banner banner-success">
                  <strong>Submitted</strong>
                  <p className="mono">{status.txHash}</p>
                  <p><a href={`https://preprod.cardanoscan.io/transaction/${status.txHash}`} target="_blank" rel="noreferrer">View on Cardanoscan</a> · It can take a minute to appear.</p>
                  <p className="muted">Share this hash with Yumeth to check it in the buyer page lookup.</p>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}

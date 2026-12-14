"use client";

import { useState, type FormEvent } from "react";
import { phaseLabel } from "../lib/tx-status";

type LookupResult =
  | { status: "confirmed"; blockHeight: number }
  | { status: "not_indexed" }
  | { status: "error"; message: string };

export function TransactionLookup() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const hash = String(new FormData(event.currentTarget).get("hash")).trim().toLowerCase();
    setPending(true);
    setResult(null);
    try {
      const response = await fetch(`/api/transactions/${encodeURIComponent(hash)}`, { cache: "no-store" });
      setResult(await response.json() as LookupResult);
    } catch {
      setResult({ status: "error", message: "Could not reach the transaction lookup. Try again." });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="lookup-title">
      <h2 id="lookup-title">Preprod transaction lookup</h2>
      <form onSubmit={lookup}>
        <label htmlFor="tx-hash">Transaction hash</label>
        <div className="search">
          <input id="tx-hash" name="hash" pattern="[0-9a-fA-F]{64}" required spellCheck={false} autoComplete="off" />
          <button disabled={pending}>{pending ? "Checking…" : "Look up"}</button>
        </div>
      </form>
      <div aria-live="polite">
        {result?.status === "confirmed" && <p className="tx" data-phase="confirmed"><strong>{phaseLabel.confirmed}</strong> Included in block {result.blockHeight}.</p>}
        {result?.status === "not_indexed" && <p className="tx" data-phase="submitted"><strong>{phaseLabel.submitted}</strong> The Preprod indexer has no record of this hash yet. Check the network and look it up again.</p>}
        {result?.status === "error" && <p>{result.message}</p>}
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { afterLookup, phaseLabel, type IndexerResult, type TxPhase } from "../lib/tx-status";

/** Follow a submitted transaction. It stays pending until the indexer reports it, and while lookups fail. */
export function TxTracker({ hash, intervalMs = 5000 }: { hash: string; intervalMs?: number }) {
  const [phase, setPhase] = useState<TxPhase>({ phase: "submitted", hash });

  useEffect(() => {
    let stopped = false;
    async function poll() {
      try {
        const response = await fetch(`/api/transactions/${hash}`, { cache: "no-store" });
        const result = (await response.json()) as IndexerResult;
        if (!stopped) setPhase((current) => (current.phase === "submitted" ? afterLookup(current, result) : current));
      } catch { /* keep showing submitted */ }
    }
    void poll();
    const timer = setInterval(poll, intervalMs);
    return () => { stopped = true; clearInterval(timer); };
  }, [hash, intervalMs]);


  return (
    <p className="tx" data-phase={phase.phase} aria-live="polite">
      <strong>{phaseLabel[phase.phase]}</strong>
      {phase.phase === "confirmed" && <span>Block {phase.blockHeight}</span>}
      <code>{hash.slice(0, 12)}…</code>
    </p>
  );
}

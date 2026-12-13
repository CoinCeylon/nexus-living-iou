/**
 * Tell a closed/declined Lace pop-up apart from a real failure. Only `signTx` can be cancelled
 * (CIP-30 code 2 = UserDeclined there); in `submitTx` code 2 is a Failure and code 1 a Refusal.
 */
export function classifyWalletError(e: unknown, phase: "sign" | "submit" = "sign"): "cancelled" | "rejected" {
  if (phase === "submit") return "rejected";
  if (typeof e === "object" && e !== null && (e as { code?: unknown }).code === 2) return "cancelled";
  const parts: string[] = [];
  if (typeof e === "string") parts.push(e);
  if (e instanceof Error) parts.push(e.message);
  if (typeof e === "object" && e !== null) {
    const { info, message } = e as { info?: unknown; message?: unknown };
    if (typeof info === "string") parts.push(info);
    if (typeof message === "string") parts.push(message);
  }
  return /declin|reject|cancel|denied|refus/i.test(parts.join(" ")) ? "cancelled" : "rejected";
}

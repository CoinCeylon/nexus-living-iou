/** Tell a closed/declined Lace pop-up apart from a real failure. CIP-30 uses code 2 for "user declined". */
export function classifyWalletError(e: unknown): "cancelled" | "rejected" {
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

/** Format integer cents as a Demo USD amount. */
export function usd(cents: string | bigint) {
  const amount = BigInt(cents);
  const sign = amount < 0n ? "-" : "";
  const abs = amount < 0n ? -amount : amount;
  return `${sign}$${(abs / 100n).toLocaleString("en-US")}.${(abs % 100n).toString().padStart(2, "0")}`;
}

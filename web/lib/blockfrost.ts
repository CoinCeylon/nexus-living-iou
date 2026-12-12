const baseUrl = "https://cardano-preprod.blockfrost.io/api/v0";

export const isTransactionHash = (value: string) => /^[0-9a-f]{64}$/.test(value);

export async function lookupPreprodTransaction(hash: string, projectId: string) {
  if (!isTransactionHash(hash)) throw new Error("Invalid transaction hash");

  const response = await fetch(`${baseUrl}/txs/${hash}`, {
    headers: { project_id: projectId },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return { status: "not_indexed" } as const;
  if (!response.ok) throw new Error(`Blockfrost returned HTTP ${response.status}`);

  const transaction = await response.json();
  if (transaction.hash !== hash || !Number.isSafeInteger(transaction.block_height) || transaction.block_height < 0) {
    throw new Error("Invalid Blockfrost response");
  }
  return { status: "confirmed", blockHeight: transaction.block_height as number } as const;
}

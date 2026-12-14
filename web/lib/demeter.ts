export const demeterPreprod = "https://cardano-preprod.blockfrost-m1.dmtr.host/api/v0";

export function demeterPreprodApiKey() {
  return process.env.DEMETER_PREPROD_API_KEY?.trim();
}

export const isTransactionHash = (value: string) => /^[0-9a-f]{64}$/.test(value);

export async function lookupPreprodTransaction(hash: string, apiKey: string) {
  if (!isTransactionHash(hash)) throw new Error("Invalid transaction hash");

  const response = await fetch(`${demeterPreprod}/txs/${hash}`, {
    headers: { project_id: apiKey },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (response.status === 404) return { status: "not_indexed" } as const;
  if (!response.ok) throw new Error(`Demeter returned HTTP ${response.status}`);

  const transaction = await response.json();
  const height = transaction?.block_height;
  if (transaction?.hash !== hash || !Number.isSafeInteger(height) || height < 0) {
    throw new Error("Invalid Demeter transaction response");
  }
  return { status: "confirmed", blockHeight: height as number } as const;
}

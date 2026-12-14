import { castProtocol } from "@meshsdk/core";
import { demeterPreprod, demeterPreprodApiKey } from "../../../lib/demeter";

export const dynamic = "force-dynamic";

/** Current Preprod protocol parameters (fee settings) for the wallet's test ADA transfer, through Demeter. */
export async function GET() {
  const apiKey = demeterPreprodApiKey();
  if (!apiKey) {
    return Response.json({ status: "error", message: "Protocol parameters need a server-side Demeter API key (DEMETER_PREPROD_API_KEY)." }, { status: 503 });
  }

  try {
    const response = await fetch(`${demeterPreprod}/epochs/latest/parameters`, {
      headers: { project_id: apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error(`Demeter returned HTTP ${response.status}`);
    const data = await response.json();
    if (typeof data?.epoch !== "number" || data.min_fee_a === undefined || data.min_fee_b === undefined) {
      throw new Error("Invalid Demeter parameters response");
    }
    // Same field mapping as Mesh's BlockfrostProvider.fetchProtocolParameters.
    return Response.json(castProtocol({
      coinsPerUtxoSize: data.coins_per_utxo_word,
      collateralPercent: data.collateral_percent,
      decentralisation: data.decentralisation_param,
      epoch: data.epoch,
      keyDeposit: data.key_deposit,
      maxBlockExMem: data.max_block_ex_mem,
      maxBlockExSteps: data.max_block_ex_steps,
      maxBlockHeaderSize: data.max_block_header_size,
      maxBlockSize: data.max_block_size,
      maxCollateralInputs: data.max_collateral_inputs,
      maxTxExMem: data.max_tx_ex_mem,
      maxTxExSteps: data.max_tx_ex_steps,
      maxTxSize: data.max_tx_size,
      maxValSize: data.max_val_size,
      minFeeA: data.min_fee_a,
      minFeeB: data.min_fee_b,
      minPoolCost: data.min_pool_cost,
      poolDeposit: data.pool_deposit,
      priceMem: data.price_mem,
      priceStep: data.price_step,
    }));
  } catch {
    return Response.json({ status: "error", message: "Demeter is unavailable. Try again." }, { status: 502 });
  }
}

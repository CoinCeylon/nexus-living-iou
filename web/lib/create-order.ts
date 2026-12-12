import { mConStr0, mConStr1, serializeData } from "@meshsdk/core";
import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import type { BuildAction } from "../../interfaces/types";

type CreateOrder = Extract<BuildAction, { action: "CreateOrder" }>;

export function encodeCreateOrder(
  input: Pick<CreateOrder, "seed" | "roles" | "faceCents" | "termMs">,
  policies: { senior: string; reserve: string },
) {
  const seed = /^([0-9a-f]{64})#(0|[1-9][0-9]{0,9})$/.exec(input.seed);
  if (!seed || Number(seed[2]) > 0xffff_ffff) throw new Error("Invalid seed output reference");

  const { buyer, tier1, tier2, tier3, financier, carrier, inspector } = input.roles;
  const keys = [buyer, tier1, tier2, tier3, financier, carrier, inspector];
  const hash28 = /^[0-9a-f]{56}$/;
  if (new Set(keys).size !== 7 || !keys.every((key) => hash28.test(key))) {
    throw new Error("CreateOrder requires seven distinct payment key hashes");
  }
  if (policies.senior === policies.reserve || ![policies.senior, policies.reserve].every((hash) => hash28.test(hash))) {
    throw new Error("CreateOrder requires two distinct claim policy IDs");
  }
  if (![input.faceCents, input.termMs].every((value) => /^[1-9][0-9]*$/.test(value))) {
    throw new Error("CreateOrder amounts and terms must be positive decimal strings");
  }
  const faceCents = BigInt(input.faceCents);
  const termMs = BigInt(input.termMs);
  if (faceCents <= 0n || termMs <= 0n || termMs > 15_552_000_000n) {
    throw new Error("CreateOrder requires positive cents and a term of at most 180 days");
  }

  const [, txHash, outputIndex] = seed;
  const seedBytes = new Uint8Array(36);
  seedBytes.set(hexToBytes(txHash));
  new DataView(seedBytes.buffer).setUint32(32, Number(outputIndex));
  const none = mConStr1([]);

  return {
    orderNftName: bytesToHex(blake2b(seedBytes, { dkLen: 32 })),
    mintRedeemer: serializeData(mConStr0([mConStr0([txHash, BigInt(outputIndex)])])),
    inlineDatum: serializeData(mConStr0([
      mConStr0([]), mConStr0(keys), faceCents, termMs,
      none, none, none, none, none, [], 0n, 0n, mConStr0([]), [],
      none, none, [], policies.senior, policies.reserve,
    ])),
  };
}

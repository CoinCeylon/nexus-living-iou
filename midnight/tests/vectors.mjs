// Scenario inputs shared by the tests and the golden vector script.
import scenario from "../../interfaces/scenario.json" with { type: "json" };

const pad32 = (hexOrBytes) => {
  const bytes = typeof hexOrBytes === "string" ? Buffer.from(hexOrBytes, "hex") : Buffer.from(hexOrBytes);
  return new Uint8Array(Buffer.concat([bytes, Buffer.alloc(32 - bytes.length)]));
};
const fill = (byte) => new Uint8Array(32).fill(byte);

export const keyHash = (byte) => pad32(Buffer.alloc(28, byte)); // 28-byte key hash, zero-padded
export const holder = { tier1: keyHash(0xc1), tier2: keyHash(0xc2), tier3: keyHash(0xc3), financier: keyHash(0xf1) };

export const financing = {
  orderName: fill(0x11),
  stateTx: fill(0x22),
  stateIndex: 0n,
  holder: holder.tier3,
  amountCents: 800_000n,
  maturityMs: 4_000_000_000_000n,
  status: 1n,
  rating: BigInt(scenario.buyerRatingCode),
  nonce: fill(0x33),
};

export const reach = {
  orderName: fill(0x11),
  stateTx: fill(0x22),
  stateIndex: 0n,
  row1: { tier: 1n, payee: holder.tier2, fundedCents: BigInt(scenario.tier2PoCapCents) },
  row2: { tier: 2n, payee: holder.tier3, fundedCents: BigInt(scenario.tier3PoCapCents) },
  nonce: fill(0x44),
};

export const minimumCents = BigInt(scenario.financeMinimumCents);
export const expectedReach = scenario.reach;
export const challenge = fill(0x55);
export const txHashA = fill(0xaa);
export const txHashB = fill(0xbb);

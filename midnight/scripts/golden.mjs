// Prints the golden vectors: node scripts/golden.mjs > vectors/golden.json
import * as rt from "@midnight-ntwrk/compact-runtime";
import { Contract } from "../managed/contract/index.js";
import { attestorKeyOf } from "../tests/attestor.mjs";
import * as v from "../tests/vectors.mjs";

const hex = (b) => Buffer.from(b).toString("hex");
const contract = new Contract({ attestorSecret: ({ privateState }) => [privateState, new Uint8Array(32)], financingSnapshot: () => { throw new Error("unused"); }, reachSnapshot: () => { throw new Error("unused"); } });
const init = await contract.initialState(rt.createConstructorContext({}, "0".repeat(64)), attestorKeyOf(new Uint8Array(32).fill(7)));
const ctx = (id) => rt.createCircuitContext({
  circuitId: id, contractAddress: rt.sampleContractAddress(),
  coinPublicKeyOrZswapState: "0".repeat(64), contractState: init.currentContractState, privateState: {},
});
const f = await contract.circuits.financingCommitment(ctx("financingCommitment"), v.financing);
const r = await contract.circuits.reachCommitment(ctx("reachCommitment"), v.reach);
const bytes = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) =>
  [k, x instanceof Uint8Array ? hex(x) : typeof x === "bigint" ? x.toString() : bytes(x)]));
console.log(JSON.stringify({
  note: "Test values only. Byte fields are lowercase hex. Key hashes are 28 bytes, zero-padded on the right to 32.",
  attestorSecret: hex(new Uint8Array(32).fill(7)),
  attestorKey: hex(attestorKeyOf(new Uint8Array(32).fill(7))),
  financing: { opening: bytes(v.financing), commitment: hex(f.result) },
  reach: { opening: bytes(v.reach), commitment: hex(r.result), result: { distinctSupplierCount: 2, uniquePassedCents: "4000000" } },
}, null, 2));

import { persistentHash, CompactTypeVector, CompactTypeBytes } from "@midnight-ntwrk/compact-runtime";

const tag = Buffer.alloc(32);
tag.write("living-iou:attestor:v1");

/** Public attestor key: persistentHash([tag, secret]), matching the contract. */
export function attestorKeyOf(secret) {
  const type = new CompactTypeVector(2, new CompactTypeBytes(32));
  return persistentHash(type, [new Uint8Array(tag), secret]);
}

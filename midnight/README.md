# Living IOU Midnight proofs

One Compact contract, [living-iou.compact](contracts/living-iou.compact), holds the financing eligibility proof (card 04) and the buyer reach proof (card 05). It runs against a local Midnight network or the Compact runtime simulator. Nothing here touches a public network.

## Pinned versions

| Tool | Version |
| --- | --- |
| Compact compiler | `0.37.0` (`compact update 0.37.0`, CLI `0.5.3`) |
| Language | `pragma language_version >= 0.20` |
| `@midnight-ntwrk/compact-runtime` | `0.22.0` |
| Node.js | 22 or newer |

## Reproduce the checks

```sh
cd midnight
npm ci
npm test   # compiles the contract, then runs 19 tests
```

## What is public and private

- **Public:** the commitment, challenge, expiry, minimum, and the result.
- **Private (witness):** the snapshot opening: order name, state reference, holder, amount, maturity, status, rating, nonce (financing), or the two child PO rows and nonce (reach). Never commit real openings. The vectors here are test values.

## Circuits

| Circuit | Who | What it checks |
| --- | --- | --- |
| `registerFinancingSnapshot`, `registerReachSnapshot` | attestor | Stores a salted commitment. Only the holder of the attestor secret can call it. |
| `revokeFinancingSnapshot`, `revokeReachSnapshot` | attestor | Removes a commitment once its order output is spent, so a proof for the old output fails. Post a fresh snapshot for the new `stateRef`. |
| `proveFinancing` | prover | Opening matches a live commitment, status is Shipped (1) or Accepted (2), amount ≥ minimum ($5,000 = 500000 cents), rating ≥ A (2), the challenge has not expired and does not outlive maturity. Returns `true`. |
| `reserveChallenge` | financier service | Reserves a challenge to one Cardano transaction hash. The same hash retries safely. A different hash is refused. |
| `proveReach` | prover | Opening matches a live commitment, both POs funded, suppliers distinct. Returns 2 suppliers and the tier-1 → tier-2 funding only. The $8,000 forwarded to tier-3 counts toward the supplier count but is not added to the total. |

## Encodings (for the attestor and the app)

- All byte fields are `Bytes<32>`. A 28-byte payment-key hash is zero-padded on the right.
- `orderName` is the 32-byte order NFT asset name. `stateTx` and `stateIndex` are the consumed order output (`txHash#index`).
- Integers are cast to a field and then to 32 bytes by the compiler. Amounts are cents. `maturityMs` is UTC POSIX milliseconds.
- Financing commitment: `persistentHash` over nine 32-byte words: tag `"living-iou:financing:v1"`, orderName, stateTx, stateIndex, holder, amountCents, maturityMs, `status + 256·rating`, nonce.
- Reach commitment: tag `"living-iou:reach:v1"`, orderName, stateTx, stateIndex, row 1 tier, row 1 payee, row 1 funded, `row2.tier + 256·row2.funded`, row 2 payee, nonce.
- The ledger clock counts seconds. `proveFinancing` takes the expiry in both milliseconds and seconds and requires them to agree.
- Rating codes: BBB=1, A=2, AA=3, AAA=4. Status codes: Shipped=1, Accepted=2.
- [vectors/golden.json](vectors/golden.json) holds the openings and expected commitments. Regenerate with `node scripts/golden.mjs > vectors/golden.json` after a deliberate encoding change, and tell the app and Cardano owners.

## What the app can show

`proveFinancing` throws one of these messages, which the app should map to an eligibility state: "Snapshot is not registered or was revoked", "Amount is below the minimum", "Buyer rating is below A", "Order is not Shipped or Accepted", "Challenge expired", "Challenge outlives maturity", "Opening does not match the commitment". `reserveChallenge` throws "Challenge is reserved to another transaction".

## Limits

The trusted attestor is a test role, not a decentralized oracle. The tests run the circuit logic in the runtime simulator. They do not generate or verify zero-knowledge proofs on a live local network.

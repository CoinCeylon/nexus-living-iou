# Living IOU v1 interfaces

The shared scenario covers one buyer, three supplier tiers, and one financier. Cardano enforces order and payout rules. Midnight checks eligibility and supplier reach against snapshots posted by a trusted test attestor. The frontend reads Cardano through a server-side Blockfrost adapter and builds transactions with Mesh. Sign with Lace on Preprod.

## Identity and data

- The order ID is lowercase `policyId.assetName`, with a 28-byte policy ID and a 32-byte NFT name. The name is Blake2b-256 of the seed transaction hash bytes followed by its output index as four big-endian bytes. The one-shot NFT policy requires that seed and one initial state output.
- `stateRef` is lowercase `txHash#index`, with a zero-based output index in decimal. Each mutation consumes the current order output and creates exactly one successor carrying its NFT. The expected reference is the consumed input. A stale reference requires a fresh build and signatures.
- Store USD amounts as unsigned integer cents. API JSON represents amounts and UTC POSIX milliseconds as canonical decimal strings. Use integer arithmetic and floor division for percentages. A policy day is 86,400,000 ms.
- A purchase order is a PO. Child IDs are `orderId/1` for tier-1 → tier-2 and `orderId/2` for tier-2 → tier-3. Each child records its parent, payer, payee, cap, document commitment, and cumulative funded cents. Require distinct configured role keys. Immutable child terms are signed by payer and payee at registration.
- The order script holds the senior and reserve assets. The datum maps senior balances to holder payment-key hashes. Senior and reserve each use a distinct authorized minting policy and the same 32-byte order NFT asset name. The policies bind minting and burning to the matching order transition. The script value must match the datum totals.
- Use the order, action, and child fields in [types.ts](types.ts) as the TypeScript boundary. The Cardano workstream publishes the Aiken blueprint and serialization vectors before live integration. The app maps fixture role names to configured addresses and 28-byte payment-key hashes.
- Document commitments are Blake2b-256 over a private random 32-byte salt followed by the raw document bytes. Keep document originals, salts, and legal names off-chain.

## Cardano actions

Use a finite half-open validity window `[from, until)`. Use `from` for timestamps written by an action. For a before-deadline action require `until <= deadline`. For an at-or-after action require `from >= deadline`.

| Action | Rules |
| --- | --- |
| CreateOrder | Buyer and tier-1 sign. Set positive face value and a positive term of at most 180 days. Store all configured role keys and create Ordered with the NFT. |
| RegisterChildPO | Payer and payee sign. Verify the root and the ordered pair of roles. Register the parent before the child. Require a positive cap, a unique child ID, and Ordered or Shipped before the acceptance deadline. |
| RecordShipment | Carrier signs in Ordered. Record the document commitment and shipment time. Set maturity to shipment time plus term and acceptance deadline to the earlier of maturity and shipment plus ten days. Mint floor(90% of face) to tier-1 as senior units and lock the rest as reserve. |
| TransferForPO | Registered payer signs in Shipped or Accepted before maturity. Debit the payer and credit the registered payee. Require a positive amount within both the payer's senior balance and the PO's remaining cap. A tier-2 → tier-3 payment also fits within the amount already funded on the parent PO minus previous payments on the child. |
| FinanceSlice | Supplier and configured financier sign in Shipped or Accepted before maturity. Move the supplier's full positive balance to the financier while paying the supplier the agreed positive quote in Demo USD in the same transaction. The financier checks the proof before signing. |
| AcceptOrder | Buyer and inspector sign in Shipped before the deadline. Deduct the smaller of the requested deduction and the locked reserve. Burn the deducted reserve units and enter Accepted. |
| AcceptAfterDeadline | Any submitter can move Shipped to Accepted at or after the acceptance deadline. Record zero deduction. |
| SettleOrder | Buyer signs in Accepted at or after maturity and funds the payment. Pay all current senior holders and tier-1's leftover reserve in Demo USD, burn the claim assets, and keep the NFT in terminal Paid. Store payout totals and preserve the funded PO history. |

The first tier-1 transfer that fully funds its linked PO while Shipped and before the acceptance deadline earns a one-time reserve reclassification of floor(1% of face) into tier-1 senior units. Burn that amount of reserve and mint the same amount of senior. After shipment and before settlement, senior total + remaining reserve + applied deduction must equal face value. Canonical payee outputs use the configured role keys. Demo USD has one token unit per cent. Keep test ADA fees and minimum output ADA separate.

## Midnight and reads

- The trusted attestor reads confirmed Cardano state and posts salted commitments to the local Midnight contract. Use Compact persistentHash with separate domain tags for financing and reach. Share openings privately. The Compact workstream owns the exact field encoding and cross-language golden vectors.
- Financing checks a committed unspent snapshot in Shipped or Accepted, enough cents, and buyer rating A or higher. The witness contains order ID, stateRef, holder, exact amount, maturity, status, rating, and nonce. Public inputs are the commitment, challenge, expiry, and minimum. The public result is eligibility. Rating codes are BBB=1, A=2, AA=3, AAA=4.
- The financier checks the private binding to the exact input and holder before signing. Challenges expire after five minutes or at maturity, whichever comes first. Reserve each challenge to one transaction hash and allow idempotent retry of that hash. A competing spend requires a fresh stateRef and proof.
- Reach opens a commitment to order ID, stateRef, two child rows, and nonce. Count distinct funded tier-2/3 payees and sum only funding from tier-1 to tier-2. The $8,000 forwarded in the scenario therefore contributes to supplier count without double-counting funds.
- Confirmed chain data and token amounts are public. Keep real buyer and supplier identities, credit evidence, provider secrets, and proof openings off-chain.
- Use `getOrder(orderId)` to read the NFT-bearing output and decode the datum. Build, collect signatures, submit, then poll by hash until included and indexed. Surface a cancelled signature, rejected transaction, stale state, and indexer delay separately.

## Scenario checks

Use [scenario.json](scenario.json) for the shared amounts. The business term is 90 days from shipment. The live Preprod run uses a 10-minute term with manual acceptance. Use Aiken tests for timestamp boundaries and early settlement, including auto-acceptance after the deadline. Reject a 270-day term, a cross-order PO, an over-cap transfer, and a repeated payout. Reject a financing proof bound to a spent order output.

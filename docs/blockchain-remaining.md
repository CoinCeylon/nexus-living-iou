# Blockchain work still to do

Everything below needs a chain, a wallet or a funded account. Everything that does not is built and tested: the validator rules and datum mirror (`web/lib/transition.ts`), the order reader and decoder, the eligibility and challenge logic, the action check API, the transaction tracker and the views. This file is the hand-off for the rest.

Status as of 14 December 2026. PRs: #11 (Cardano base), #13 (transitions), #14 (Midnight), #15 to #18 (web).

## 0. What you need first

| Need | Why | Who |
| --- | --- | --- |
| A Demeter Cardano Preprod API key | Order reads, fee parameters, transaction lookup and submission | Yumeth |
| Lace wallets on Preprod with test ADA (faucet) | One per role: buyer, tier-1, tier-2, tier-3, financier, carrier, inspector. Seven distinct payment keys are required | Everyone |
| A Demo USD test token | Settlement and financing quotes are paid in it. One token unit per cent | Kavinda |
| Docker and the local Midnight network | Real proofs and the attestor contract | Sachintha |
| Merged PRs #11 and #13 | The validator that the app builds against | Kavinda, Yumeth |

## 1. Cardano (Kavinda, with Yumeth)

1. **Merge #11 and #13.** Re-run `aiken fmt --check && aiken check -D && aiken build` on main and commit the blueprint.
2. **Mint Demo USD on Preprod.** A one-key native script policy is enough for a test token. Record the policy ID and asset name. They are the `AssetClass` parameter of `order`.
3. **Apply the script parameters, in this order** (see `cardano/README.md`):
   1. `order` takes the Demo USD asset. The result is the order hash `H`: the NFT policy ID and the script address.
   2. `senior` and `reserve` each take `H`. The results are `S` and `R`.

   Put `S` and `R` in `web/.env.local` (`LIVING_IOU_SENIOR_POLICY`, `LIVING_IOU_RESERVE_POLICY`).
4. **Run each action once on Preprod** and fix what the unit tests cannot show:
   - CreateOrder, RecordShipment, RegisterChildPO (both), TransferForPO (both, with the reward), FinanceSlice, AcceptOrder, AcceptAfterDeadline, SettleOrder.
   - **Execution budgets and script size.** Check each transaction fits the Preprod limits. If the order validator is too large, publish it as a reference script.
   - **Collateral** for every script transaction.
   - **Minimum ADA** on the order output once the claim tokens are added. Keep ADA fees and minimum output ADA separate from Demo USD.
   - **Validity range to slot conversion.** The validator reads `[from, until)` in POSIX milliseconds and the builder converts to slots. Check the boundary cases in a real transaction, especially how `until` rounds.
5. **Cross-check encodings with the app.** Build the datum with `web/lib/order-datum.ts` and compare the bytes with the Aiken serialization vectors (`cardano/vectors/`). Add vectors for every redeemer. The constructor order is RegisterChildPO, RecordShipment, TransferForPO, FinanceSlice, AcceptOrder, AcceptAfterDeadline, SettleOrder (0 to 6).
6. **Finance transaction check.** Confirm one transaction moves the claim and pays the supplier the quote, signed by both.
7. **Settle on the 10-minute live term** (`liveTermMs: 600000`) with manual acceptance, then confirm the payouts on chain.

## 2. Web transaction builder (Yumeth and Kaveesha)

The app already checks an action (`POST /api/actions`) and reads the order. What is missing is turning a checked action into a transaction.

1. **Connect Lace** (CIP-30 through Mesh `BrowserWallet`) on Preprod. Show which role the connected key holds by comparing its payment key hash with the order roles.
2. **Build one transaction per action** with `MeshTxBuilder`, using `preflight()` as the spec:
   - Spend the current order output with the redeemer, attach the script (or reference script), write the successor datum with `encodeOrderDatum`, and keep the NFT.
   - Set the claim token totals from `preflight().next`, and mint or burn by `preflight().mint` under the senior and reserve policies.
   - Add every key in `preflight().signers` as a required signer.
   - Set the validity interval from `from` and `until`.
   - FinanceSlice pays the supplier the quote in Demo USD. SettleOrder pays each entry of `settlementOutputs()` to the holder's key.
3. **Sign and submit.** Drive the `TxPhase` states in `web/lib/tx-status.ts`: awaiting signature, submitted (then `TxTracker`), confirmed, rejected, stale. Show a cancelled signature separately from a rejected transaction.
4. **Multi-signer flows.** RegisterChildPO, FinanceSlice and AcceptOrder need two signers. Decide how the second signature is collected: pass the partial transaction between wallets, or sign in sequence on one machine for the demo.
5. **Stale state.** If the order output moved after building, rebuild against the new `stateRef`. `preflight` already reports `stale_state`. The builder must re-read the order before submitting.
6. **Wire the supplier transfer first** (card 06). It is the first live action to show.
7. **CreateOrder from the app.** `web/lib/create-order.ts` encodes the seed, NFT name, mint redeemer and datum. Add the mint transaction and the seed selection.

## 3. Midnight (Sachintha, with Yumeth)

1. **Run a local Midnight network** (Docker) and deploy `midnight/contracts/living-iou.compact`. Record the contract address and the attestor key (the hash of the attestor secret).
2. **Run real proofs.** The 19 tests run the circuits in the runtime simulator. Generate and verify proofs on the local network for a passing case, an amount below the threshold, and a spent order output.
3. **Build the attestor service.** It reads confirmed Cardano state, builds a snapshot opening from the current order output (order name, `stateTx`, `stateIndex`, holder, amount, maturity, status, rating, nonce), posts the commitment with `registerFinancingSnapshot` and `registerReachSnapshot`, and calls the `revoke…` circuits when the output is spent. Use the byte encodings in `midnight/README.md`.
4. **Challenge service.** Issue a challenge (`newChallenge()`, expiry from `challengeExpiry()`), expose it as a `FinanceProofRequest`, and call `reserveChallenge(challenge, txHash)` before the financier signs. The same hash may retry. A different hash must be refused.
5. **Connect the financier screen.** Replace the computed checks in `web/app/financier/page.tsx` with the proof result, and use `proofState()` to show the error cases.
6. **Cross-language vectors.** Check that the Cardano `stateRef` and order-name encodings the attestor uses match `midnight/vectors/golden.json`.
7. **Rating source.** The rating (code 2 for A) comes from the trusted test attestor. Document that it is a test role, not an oracle.

## 4. Integration run and submission (Yumeth, Kaveesha)

1. Rehearse one order end to end on Preprod with real wallets: two supplier transfers, early payment, inspection deduction, final settlement, then the rejected 270-day term and the wrong-order PO.
2. Record the video (card 08). Say which steps use live chain data (Preprod reads and transactions, local Midnight) and which use the fixture or the simulator.
3. Update `docs/walkthrough.md` so every row is marked live or not.
4. Move cards to Done once each PR is merged.

## 5. Security and hygiene

- Keep recovery phrases, signing keys and provider credentials in `.env.local` or the wallet only. Never commit them.
- The validator does not check the claim policy IDs in the datum against the deployed scripts. The app refuses an order whose datum names other policies (`web/lib/chain-order-source.ts`). Keep that check.
- Everything is a test prototype on Preprod with test assets.

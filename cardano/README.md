# Living IOU Cardano contracts

The Aiken project for the order lifecycle validator and the order NFT, senior, and reserve policies. The rules come from the [v1 interface spec](../interfaces/README.md) and the amounts from the [shared scenario](../interfaces/scenario.json).

## Pinned versions

| Tool | Version | Where it is pinned |
| --- | --- | --- |
| Aiken compiler | `v1.1.24` | `compiler` in [aiken.toml](aiken.toml) and the CI workflow |
| Aiken stdlib | `v4.0.0` | [aiken.toml](aiken.toml) and [aiken.lock](aiken.lock) |
| Plutus | `v3` | [aiken.toml](aiken.toml) |

Install the pinned compiler with [aikup](https://aiken-lang.org/installation-instructions):

```sh
aikup install v1.1.24
aiken --version   # aiken v1.1.24+bacbeb3
```

## Run the checks

Run these from this `cardano/` folder. CI runs the same three commands on every pull request that touches `cardano/`.

```sh
aiken fmt --check   # formatting
aiken check -D      # type-check and run all tests; -D fails on warnings
aiken build         # compile validators and write plutus.json
```

Run one test or module with `aiken check -m <name>`, for example `aiken check -m rejects_270_day_term`.

## Layout

- `validators/order.ak` is the order validator. Its `mint` handler is the one-shot order NFT policy (CreateOrder), so the NFT policy ID, the order script hash and the order address all share one hash. Its `spend` handler is the order state machine.
- `validators/claims.ak` holds the `senior` and `reserve` policies.
- `lib/living_iou/types.ak` defines the datum and redeemers. It mirrors [types.ts](../interfaces/types.ts).
- `lib/living_iou/create.ak` holds the CreateOrder rules, `claims.ak` the claim-policy rule, `window.ak` the validity-window helpers and `policy.ak` the spec's fixed numbers.
- `lib/living_iou/fixtures.ak` holds placeholder keys and transactions for tests only.
- `vectors/create-order.json` holds serialization vectors for the app. `lib/living_iou/vectors.test.ak` checks the same values.
- `plutus.json` is the blueprint that the app reads. Rebuild and commit it whenever a datum, redeemer, parameter or rule changes, and tell the app workstream. CI fails if the committed blueprint is out of date.

## Status

| Action | State |
| --- | --- |
| CreateOrder | Done: order NFT mint with all CreateOrder rules |
| Senior and reserve policies | Done: mint or burn only inside a transition of the order whose datum names them |
| RecordShipment, AcceptOrder, AcceptAfterDeadline | Next (card 02) |
| RegisterChildPO, TransferForPO, FinanceSlice, SettleOrder | Card 03 |

Until the transitions land, every spend of an order output fails. Do not create orders on Preprod yet: they could never move, and the script hash changes with each release.

## Deploying

Each script is parameterized, and the parameters must be applied in this order:

1. `order` takes the Demo USD asset as `AssetClass { policy_id, asset_name }`. The result is the order hash `H`: the order NFT policy ID and the order script address.
2. `senior` and `reserve` each take `H` as a 28-byte `ByteArray`. The results are the senior policy `S` and the reserve policy `R`.

```sh
aiken blueprint apply -m order -v order -o applied.json <demo-usd-cbor-hex>
aiken blueprint apply -i applied.json -m claims -v senior -o applied.json 581c<H>
aiken blueprint apply -i applied.json -m claims -v reserve -o applied.json 581c<H>
```

CreateOrder writes `S` and `R` into the datum, and the order validator cannot check them against the deployed policies. A reader must therefore check these three things before trusting an order:

- The order output sits at the address of `H` and holds exactly one NFT under `H`.
- The datum's `senior_policy` equals `S`.
- The datum's `reserve_policy` equals `R`.

## Order identity

The order NFT name is `blake2b_256(seedTxHash ++ uint32BigEndian(seedIndex))`. The order ID is lowercase `H.nftName` in hex. On-chain a PO reference is `PoId { order_name, index }`: `index` 0 is the root order, 1 is `orderId/1` and 2 is `orderId/2`. RegisterChildPO and TransferForPO (card 03) will reject a reference to another order's PO.

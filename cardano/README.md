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

- `lib/living_iou/policy.ak` holds the spec's fixed numbers: the policy day, the 180-day term limit, the 10-day acceptance window, the 90% senior split, and the 1% reward. Its tests check them against the scenario fixture.
- `validators/` will hold the order validator and the minting policies.
- `plutus.json` is the blueprint that the app reads. `aiken build` writes it, and it is committed once the project has validators. Rebuild and commit it whenever a datum, redeemer, or parameter changes, and tell the app workstream.

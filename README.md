# Living IOU

Living IOU is a UniHack prototype for passing a buyer's payment promise to smaller suppliers. A supplier can hold its claim until settlement or sell it to a financier for early payment.

## Development
Web app: `cd web && npm ci && npm run dev` (Node 22 or newer). Cardano contracts: see [cardano/README.md](cardano/README.md) once PR #11 lands. Midnight proofs: see [midnight/README.md](midnight/README.md).

The [buyer workspace](web/README.md) can run against the shared fixture while the on-chain actions are under development.

The [v1 interface specification](interfaces/README.md) defines what the Cardano validator, Midnight proof service, and web app exchange. The [TypeScript types](interfaces/types.ts) and [shared scenario](interfaces/scenario.json) give each workstream the same starting data.

Use Cardano Preprod with test assets and a local Midnight network. The prototype records simulated obligations and test payments. Keep wallet recovery phrases, signing keys, and provider credentials local.

Branch from `main`, open a pull request with the verification steps, and ask a teammate to review. Coordinate schema changes in the same PR as the fixture and affected consumers.

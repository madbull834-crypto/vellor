# BSC deployment and hosting runbook

Testnet uses chain 97 and valueless tokens. Mainnet uses chain 56 and real USDT; deploy only after an independent audit and legal review.

## Mainnet release sequence

Everything is driven by one git-ignored file, `.env.mainnet` (template: `.env.mainnet.example`). Run every command from the repository root.

**Before you start:** create the Safe multisig on BSC mainnet that will own upgrades, choose the development-fund and genesis (root) wallets, fund the deployer wallet with BNB for gas (the deploy uses about 6M gas; the dry run states the minimum), and create an empty PostgreSQL 15+ database for mainnet.

| Step | Command | What it does |
|---|---|---|
| 1 | `npm test && npm run typecheck && npm run build` | All tests and builds must pass on the commit you deploy. |
| 2 | `npm run mainnet:check` | Validates `.env.mainnet` offline: key format, addresses, distinct roles, official USDT, HTTPS RPCs, database URL. Prints the deployer address. |
| 3 | `npm run mainnet:rehearse` | Deploys to an in-memory fork of BSC mainnet using your addresses. Confirms the Safe exists and the full deploy works. Sends nothing. |
| 4 | `npm run mainnet:dry-run` | Connects to the real chain with your deployer key and runs every check (USDT is BSC-USD with 18 decimals, upgrade owner is a contract, roles are not the deployer, deployer has enough BNB at the live gas price). Prints the values and sends nothing. |
| 5 | `npm run mainnet:deploy` | **Sends the real transactions.** Deploys the proxy, transfers ownership to the Safe and writes `deployments/bsc-mainnet.json`. |
| 6 | Commit `deployments/bsc-mainnet.json` and `contracts/.openzeppelin/bsc.json` | Future upgrades need the OpenZeppelin manifest. Neither file holds secrets. |
| 7 | `npm run mainnet:verify` | Verifies the proxy and implementation source on BscScan (needs an Etherscan.io V2 API key in `BSCSCAN_API_KEY`). |
| 7b | `npm run mainnet:site` | Builds the static website for the deployed contract into `frontend/dist-mainnet` (chain 56, 18 decimals). It reads the contract and its events directly, so it needs no API or database. Upload the folder to any static host that serves `index.html` for unknown paths. |
| 8 | `npm run mainnet:env` | Writes `.env.production` for hosting from `.env.mainnet` and the deployment record, without the private key or BscScan key. Creates a random database password the first time and keeps it on later runs. The previous file is kept as `.env.production.bak`. |
| 9 | `npm run production:check` | Validates `.env.production`. |
| 10 | `npm run production:up` | Builds and starts the Docker stack: PostgreSQL, the Prisma migration job, the API, the indexer and the website. |

After step 5, open the proxy on BscScan and confirm the owner is the Safe. Then remove `DEPLOYER_PRIVATE_KEY` from `.env.mainnet` or keep the file offline; the deployer has no role after deployment.

The frontend uses the indexed API for large historical/team reads and continues to read balances and transaction-critical state directly from the contract. The API and indexer share PostgreSQL; the indexer follows finalized blocks and rewinds on reorgs.

## Mainnet addresses (BSC, chain 56)

Deployed 2026-12-24 from block 141076289. The full record is in `deployments/bsc-mainnet.json`.

- Vellfire proxy (the address members use): `0xef8200Dd3994967aaDB9BE0F7EfC3d47E133fD04`
- Implementation: `0x0C145355380B14bDe3B25E4b3550583c81073939`
- Payment token: BSC-USD `0x55d398326f99059fF775485246999027B3197955` (18 decimals)
- Upgrade owner: `0xd3F03CCa0863631099544a3158ceb7dc7F8b5a4E` (single wallet, also the deployer)
- Development fund: `0xf9E623590E28bA061c7b6797F58c8A69810B611E`
- Genesis / root member: `0x5BAfF3F29c1E005e5C0c179B24688862f2643144`

Upgrades: `PROTOCOL_PROXY_ADDRESS=0xef8200Dd3994967aaDB9BE0F7EfC3d47E133fD04 DEPLOY_ENV_FILE=../.env.mainnet npm run validate-upgrade:mainnet -w contracts` first, then the same with `upgrade:mainnet`. Both need `contracts/.openzeppelin/bsc.json`.

## Testnet addresses

- Vellfire proxy: `0xc2dD90d2fED2Ad94F4D595395d02CCa6E2571838` (from block 148212738)
- Payment token: `MockUSDT` `0x59ab714Eb2ff96869504302e38d5E8459009e84C` (6 decimals)

## 1. Release checks

- Run `npm test`, `npm run typecheck` and `npm run build`.
- Run `npm audit --omit=dev` and review critical and high findings.
- The compiled runtime is close to the EIP-170 size limit. Check the size after any bytecode change.
- An independent audit and legal review are required before any use with real funds.

## 2. Contract deployment

Vellfire needs its own proxy. Fund a testnet-only deployer with test BNB, configure `.env` from `.env.example`, then run:

```bash
npm ci
npm test
npm run deploy:testnet -w contracts
```

The script accepts only chain 97 or 56. It prints the proxy, implementation and deployment block; copy the proxy and block into both frontend and indexer settings.

## 3. Production configuration

Balances and transaction-critical state come from contract storage. Team and historical views use the read-only indexer API when `VITE_API_BASE_URL` is configured.

```bash
cp .env.production.example .env.production
npm ci
npm run production:check
```

- `VITE_PROTOCOL_ADDRESS` and `VITE_PROTOCOL_START_BLOCK` are the proxy and the block it was deployed in.
- `VITE_LOGS_RPC_URL` must allow `eth_getLogs` from browsers, with ranges of at least 45,000 blocks and history back to the deployment block. BNB Chain's own public testnet endpoints refuse these requests.
- Every `VITE_` value is public and built into the site. Rebuild after changing one, and never put a private RPC key or wallet key in them.

## 4. Start the site

Install Docker Engine with the Compose plugin on the server, copy the repository and `.env.production` there (never `.env.mainnet`), then run:

```bash
npm run production:up      # build and start everything
npm run production:ps      # status: migrate should show "Exited (0)", the rest "Up"
npm run production:logs    # follow all logs (Ctrl+C to stop following)
npm run production:down    # stop the stack; the database volume is kept
```

The stack starts in this order: `db` (PostgreSQL 16, data in the `vellfire-db` volume, not reachable from outside the stack) → `migrate` (applies `backend/prisma/migrations`, then exits) → `api` and `indexer` → `web`. Every start re-runs `migrate`, which skips migrations already applied.

Nginx serves the site and proxies `/api` on `127.0.0.1:8080`. Terminate HTTPS in front of it.

**Database password.** `POSTGRES_PASSWORD` in `.env.production` is fixed when the volume is first created. Keep it; changing it later locks the API and indexer out of the existing data.

**Backups.** `npm run production:backup` writes a compressed dump to `backups/`. Copy those off the server. The indexed data can also be rebuilt from the chain: stop the stack, remove the `vellfire-db` volume and start again (slow).

Without Docker, run `npm run build -w frontend` and serve `frontend/dist` from any static host. See `deploy/nginx.conf`.

## 5. Payment history and monitoring

The indexer reads events from the deployment block, stores normalized rows in PostgreSQL and serves them through the API. Browser-side event reads remain the fallback when `VITE_API_BASE_URL` is empty.

Monitor `/healthz` and both RPC endpoints. If the events RPC fails, balances and totals keep working and only the payment lists show an error.

## 6. Recovery

Nothing on the server needs a backup: rebuild the site from the repository. Keep deployment output, verified source, initializer values and upgrade transaction records outside the server.

## 7. Upgrades

Validate the storage layout, upgrade with the proxy owner's key, then verify:

```bash
npm run validate-upgrade:testnet -w contracts
npm run upgrade:testnet -w contracts
npm run verify-upgrade:testnet -w contracts
```

## 8. Rollback and incident boundaries

- Frontend: roll back to a previous reviewed image.
- Smart contract: a UUPS upgrade is not an ordinary rollback. A corrective implementation must pass storage validation and be signed by the proxy owner.
- Pause functionality does not exist. The incident plan must account for the inability to pause registrations or claims.

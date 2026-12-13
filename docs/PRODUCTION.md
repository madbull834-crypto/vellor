# BSC testnet hosting runbook

Vellfire runs on BSC testnet (chain 97) only. It uses valueless test tokens and must not be used with real funds.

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

The script refuses any chain other than 97. It prints the proxy, implementation and deployment block; copy the proxy and block into the frontend settings.

## 3. Production configuration

The site is static files. Balances, teams and income totals come from the contract's storage, and payment history comes from its events. There is no database, API or private key on the server.

```bash
cp .env.production.example .env.production
npm ci
npm run production:check
```

- `VITE_PROTOCOL_ADDRESS` and `VITE_PROTOCOL_START_BLOCK` are the proxy and the block it was deployed in.
- `VITE_LOGS_RPC_URL` must allow `eth_getLogs` from browsers, with ranges of at least 45,000 blocks and history back to the deployment block. BNB Chain's own public testnet endpoints refuse these requests.
- Every `VITE_` value is public and built into the site. Rebuild after changing one, and never put a private RPC key or wallet key in them.

## 4. Start the site

Install Docker Engine with the Compose plugin, then run:

```bash
npm run production:up
docker compose --env-file .env.production -f deploy/docker-compose.production.yml ps
```

Nginx serves the site on `127.0.0.1:8080`. Terminate HTTPS in front of it.

Without Docker, run `npm run build -w frontend` and serve `frontend/dist` from any static host. See `deploy/nginx.conf`.

## 5. Payment history and monitoring

A browser's first visit reads all events from the deployment block and keeps them locally; later visits read only new blocks. BSC testnet adds roughly 190,000 blocks a day, about five requests per day of history, so the first visit gets slower as the contract ages. Redeploying or using an RPC with larger ranges shortens it; the optional indexer in `backend/` is the long-term alternative.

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

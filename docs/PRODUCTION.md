# BSC testnet hosting runbook

Vellfire runs on BSC testnet (chain 97) only. It uses valueless test tokens and must not be used with real funds.

## Testnet addresses

- Vellfire proxy: not deployed yet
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

The script refuses any chain other than 97. It prints the proxy, implementation and deployment block; copy these into the frontend and indexer settings.

## 3. Production application configuration

Create the server-only runtime file:

```bash
cp .env.production.example .env.production
```

Set the testnet proxy and its deployment block in both frontend and indexer fields. `DATABASE_URL` must use hostname `postgres` for the provided Compose stack. Use independent authenticated RPC endpoints for the frontend and indexer when possible.

Validate before building:

```bash
npm run production:check
```

The check rejects chain IDs other than 97, mismatched proxy addresses, token decimals other than 6, insecure RPC URLs, missing deployment block and default database credentials.

## 4. Start the production stack

Install Docker Engine with the Compose plugin, then run:

```bash
docker compose --env-file .env.production -f deploy/docker-compose.production.yml config
npm run production:up
docker compose --env-file .env.production -f deploy/docker-compose.production.yml ps
```

The stack provides:

- private PostgreSQL storage (not published to the host);
- a one-shot Prisma migration gate;
- one API process with `/health` and database-aware `/ready` endpoints;
- one continuously supervised indexer protected by a PostgreSQL advisory lock; and
- an Nginx static frontend on `127.0.0.1:8080`.

Terminate HTTPS in front of port 8080. Do not expose PostgreSQL or the API container directly to the internet.

## 5. Initial indexing and monitoring

The indexer begins at `INDEXER_START_BLOCK` and stores finalized events only. Initial synchronization can take time. Before launch, confirm:

- `/ready` returns the expected chain ID and a non-null checkpoint;
- the checkpoint remains within the configured confirmation lag of BSC head;
- member totals and claim totals reconcile with direct on-chain reads;
- only one indexer holds the database lock; and
- RPC throttling/retry logs remain within operational limits.

Alert on API readiness failures, indexer checkpoint lag, repeated RPC errors, container restarts, PostgreSQL disk usage and backup failures.

## 6. Backups and recovery

- Take encrypted daily PostgreSQL backups and regularly test restoration.
- Retain deployment output, verified source, initializer values and upgrade transaction records outside the server.
- The database is a read model and can be rebuilt from the deployment block. Never alter on-chain truth to match a database.
- For an API/indexer incident, stop the indexer, restore or recreate the database, apply migrations, then replay from the deployment block.

## 7. Upgrades

Validate the storage layout, upgrade with the proxy owner's key, then verify:

```bash
npm run validate-upgrade:testnet -w contracts
npm run upgrade:testnet -w contracts
npm run verify-upgrade:testnet -w contracts
```

## 8. Rollback and incident boundaries

- Frontend/API/indexer: roll back to a previous reviewed image if database compatibility permits.
- Database: restore a tested backup or replay from chain.
- Smart contract: a UUPS upgrade is not an ordinary rollback. A corrective implementation must pass storage validation and be signed by the proxy owner.
- Pause functionality does not exist. The incident plan must account for the inability to pause registrations or claims.

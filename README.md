# Vellfire

Upgradeable BNB Smart Chain implementation derived from the supplied Community Funding Protocol specification. Read [REQUIREMENTS.md](./REQUIREMENTS.md), [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md), and [docs/PRODUCTION.md](./docs/PRODUCTION.md) before any public deployment.

## What is implemented

- UUPS-upgradeable Solidity participation contract for BSC/BEP-20 USDT, with owner-restricted implementation upgrades.
- Exact $20 accounting: $10 Working Matrix, $6 Single-Leg reserve, $3 Non-Working reserve, $1 Weekly Superstar fund.
- Sponsor graph, breadth-first binary matrix, direct/upline rewards, automatic levels and re-entry, ranks, weekly competition, and claims.
- Withdrawal settlement at 80% user / 15% weekly star-club royalty (3% accumulated for each of the 1–5 Star clubs) / 5% development.
- Premium React wallet UI with BSC validation, exact approval, registration, on-chain dashboard reads, referral links, and explorer receipts.
- Fast PostgreSQL-backed team and payment-history reads through the read-only Fastify/Prisma indexer, with browser event reads as a fallback.
- The indexer uses finality lag, idempotent logs, checkpoints, replay, and reorg rewind.
- Contract, frontend utility, and indexer-boundary tests.

The project supports BSC testnet (97) and a guarded BSC mainnet (56) release path. It must not be used with real funds without independent audit and legal review.

## Requirements

- Node.js 20+
- npm 10+
- PostgreSQL 15+ only if you run the optional indexer

## Local setup

```bash
cp .env.example .env
npm install
npm test
npm run build
```

Start the web app:

```bash
npm run dev -w frontend
```

Set `VITE_PROTOCOL_ADDRESS`, `VITE_PROTOCOL_START_BLOCK` (the block the proxy was deployed in) and `VITE_RPC_URL`. `VITE_LOGS_RPC_URL` must be an RPC that allows `eth_getLogs`; BNB Chain's own public testnet endpoints do not. `VITE_WALLETCONNECT_PROJECT_ID` is optional: when omitted, the frontend enables EIP-6963 multi-provider discovery plus a generic EIP-1193 injected connector. This supports SafePal, MetaMask, Trust Wallet, Rabby, Binance Wallet, and other compatible EVM wallets when installed or opened through their mobile DApp browser. Set a real Reown project ID only if connections from ordinary mobile Safari/Chrome are required. The frontend reads the USDT token address directly from the deployed protocol contract, avoiding a second address that could drift out of sync. Without a valid protocol address, the UI deliberately shows a setup state instead of mock production metrics.

Testnet USDT is the included `MockUSDT`. Its `mint` function is public, so any wallet can mint valueless test tokens through the testnet explorer.

### Run everything locally

`npm run dev:local` starts a private blockchain, deploys Vellfire with sample members, and runs the site at http://localhost:5173. Nothing is sent to BSC testnet, and all data resets on each start.

## Contract deployment

For testnet-only validation, deploy the included 6-decimal mock USDT first:

```bash
npm run deploy:mock-usdt:testnet -w contracts
```

The command mints 1,000,000 test USDT to the deployer and prints the `USDT_ADDRESS` value for the protocol configuration. Its `mint` function is intentionally public and must never be used as a production token.

1. Resolve the critical questions in `OPEN_QUESTIONS.md` and select independently reviewed recipient vaults and a multisig upgrade owner. The current testnet configuration may reuse the deployer for validation only; production should separate custody roles.
2. Fund the deployer with BSC testnet BNB.
3. Configure `.env`; never commit the key.
4. Run `npm run deploy:testnet -w contracts`.
5. Independently verify the proxy, implementation, initializer arguments, and upgrade owner, then verify source on BscScan.
6. Copy the proxy address and deployment block into the frontend environment variables and rebuild.

Future implementations are deployed with `PROTOCOL_PROXY_ADDRESS=<proxy> npm run upgrade:testnet -w contracts`. The command preserves the proxy address and state, validates storage compatibility, and requires the current proxy owner to sign the upgrade.

For hosting, follow [docs/PRODUCTION.md](./docs/PRODUCTION.md).

The deployment script does not deploy placeholder pool vaults. Externally owned accounts should not be used as production pool destinations.

## BSC Testnet deployment

Vellfire has its own proxy. After redeploying with `npm run deploy:testnet -w contracts`, copy the printed values into `PROTOCOL_PROXY_ADDRESS`, `VITE_PROTOCOL_ADDRESS` and `VITE_PROTOCOL_START_BLOCK`, and record them here.

| | Address |
|---|---|
| Vellfire proxy (from block 148212738) | `0xc2dD90d2fED2Ad94F4D595395d02CCa6E2571838` |
| Test USDT (`MockUSDT`, 6 decimals) | `0x59ab714Eb2ff96869504302e38d5E8459009e84C` |

Commit `contracts/.openzeppelin/bsc-testnet.json` after deploying. Future upgrades need it.

## Verification and security

The contract uses an ERC-1967 UUPS proxy. Only the owner can authorize a compatible implementation upgrade; registration funds cannot be moved through an arbitrary admin call. Use a reviewed multisig and timelock as the production owner. Tests are necessary, not sufficient: commission an independent smart-contract and storage-layout audit and obtain legal review before any public financial launch.

## Production operations

- Validate runtime configuration with `npm run production:check`.
- `deploy/docker-compose.production.yml` runs the static frontend. There is no database to operate.
- Terminate TLS at a managed load balancer or host Nginx and proxy it to `127.0.0.1:8080`.
- Monitor `/healthz` and the health of both RPC endpoints.
- Roll back the frontend with a previous image. Contract upgrades require a separately audited implementation and multisig transaction.

## Source document caveat

The PDF includes promotional return multipliers and inconsistent tables. This project does not present them as guaranteed returns or convert them into code by assumption.

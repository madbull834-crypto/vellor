# Architecture

```text
Wallet (BSC) ── approve/register ──> Vellfire
                                      ├── 10 USDT → working ledger/reserve
                                      ├──  6 USDT → single-leg ledger/reserve
                                      ├──  3 USDT → non-working ledger/reserve
                                      └──  1 USDT → five-star accumulator
                                             │
Participant ── claim ────────────────────────┼── 80% → participant
                                             ├── 15% → star clubs, 3% each for 1–5 Star (empty club → next open week)
                                             └──  5% → development fund
                                                │
Contract storage and events ── public RPC ──> Web app (no server in between)
```

The contract is the authority for registration and token movement. The web app reads balances from its storage and payment history from its events. The indexer, database and API in `backend/` are optional and the site does not use them. Pool vault implementations are intentionally not supplied until their payout state machines are clarified.

## Trust model

- The protocol uses an ERC-1967 UUPS proxy; the proxy owner can install new implementation code.
- Production ownership must be transferred immediately to a reviewed multisig/timelock. A personal deployer key is not acceptable.
- The token and development-fund addresses are fixed during proxy initialization and have no ordinary setter. Working, Non-Working and club funds remain in internal contract reserves; there are no external pool addresses.
- A deployment is correct only if the implementation, proxy, initializer arguments and final owner are independently verified before use.
- PostgreSQL and the API are disposable read models. They cannot authorize or alter on-chain transfers.

## Future modularization

The current implementation keeps the reward engine together. A future major version should consider independently audited modules such as `WorkingPool`, `NonWorkingPool`, `MatrixPlacement`, `RoyaltyPool`, and `WithdrawalRouter`, each with a complete conservation invariant and bounded execution.

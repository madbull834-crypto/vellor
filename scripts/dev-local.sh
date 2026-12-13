#!/usr/bin/env bash
# Runs the full Vellfire stack on this computer against a private chain.
# Optional: LOCAL_WALLET=0x... gives your own wallet local BNB and test USDT.
set -euo pipefail
cd "$(dirname "$0")/.."
L="$PWD/.local"; PG_PORT=55432
for port in 8545 4000 5173 $PG_PORT; do
  if lsof -tiTCP:$port -sTCP:LISTEN >/dev/null; then echo "Port $port is already in use. Stop that program first."; exit 1; fi
done
rm -rf "$L"; mkdir -p "$L"
pids=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${pids[@]}"; do pkill -P "$pid" 2>/dev/null || true; kill "$pid" 2>/dev/null || true; done
  pg_ctl -D "$L/db" -m fast stop >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM
wait_port() { for _ in $(seq 1 120); do nc -z 127.0.0.1 "$1" 2>/dev/null && return; sleep 0.5; done; echo "Port $1 did not start. See $L"; exit 1; }

# Hardhat's public account 0. It overrides the real key in .env for this process only.
export DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
ACCOUNT0=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
export GENESIS_PARTICIPANT=$ACCOUNT0 DEVELOPMENT_FUND_ADDRESS=0xa0Ee7A142d267C1f36714E4a8F75612F20a79720 UPGRADE_OWNER_ADDRESS=$ACCOUNT0
export BSC_TESTNET_RPC_URL=http://127.0.0.1:8545

echo "1/4 Starting the local chain"
(cd contracts && VELLFIRE_LOCAL=1 exec npx hardhat node --hostname 127.0.0.1 --port 8545) >"$L/chain.log" 2>&1 & pids+=($!)
wait_port 8545

echo "2/4 Deploying Vellfire and sample members"
(cd contracts && npx hardhat run scripts/deploy-mock-usdt.ts --network bscTestnet) >"$L/token.log" 2>&1
export USDT_ADDRESS=$(sed -n 's/^USDT_ADDRESS=//p' "$L/token.log")
(cd contracts && npx hardhat run scripts/deploy.ts --network bscTestnet) >"$L/deploy.log" 2>&1
export PROTOCOL_PROXY_ADDRESS=$(sed -n 's/^PROTOCOL_PROXY_ADDRESS=//p' "$L/deploy.log")
[ -n "$PROTOCOL_PROXY_ADDRESS" ] || { cat "$L/deploy.log"; exit 1; }
(cd contracts && npx hardhat run scripts/seed-local.ts --network bscTestnet) 2>&1 | tee "$L/seed.log"

echo "3/4 Starting the database, API and indexer"
initdb -D "$L/db" -U vellfire -A trust >"$L/db-init.log"
pg_ctl -D "$L/db" -l "$L/db.log" -o "-p $PG_PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
createdb -h 127.0.0.1 -p $PG_PORT -U vellfire vellfire
export DATABASE_URL=postgresql://vellfire@127.0.0.1:$PG_PORT/vellfire
export INDEXER_CHAIN_ID=97 INDEXER_RPC_URL=$BSC_TESTNET_RPC_URL INDEXER_PROTOCOL_ADDRESS=$PROTOCOL_PROXY_ADDRESS INDEXER_START_BLOCK=1 INDEXER_CONFIRMATIONS=0 INDEXER_INTERVAL_MS=2000 PORT=4000 HOST=127.0.0.1
npx prisma generate --schema backend/prisma/schema.prisma >"$L/migrate.log" 2>&1
npx prisma migrate deploy --schema backend/prisma/schema.prisma >>"$L/migrate.log" 2>&1
(cd backend && exec npx tsx src/server.ts) >"$L/api.log" 2>&1 & pids+=($!)
(cd backend && exec npx tsx src/indexer.ts --watch) >"$L/indexer.log" 2>&1 & pids+=($!)
wait_port 4000

echo "4/4 Starting the site"
export VITE_CHAIN_ID=97 VITE_RPC_URL=$BSC_TESTNET_RPC_URL VITE_PROTOCOL_ADDRESS=$PROTOCOL_PROXY_ADDRESS VITE_GENESIS_SPONSOR=$ACCOUNT0 VITE_TOKEN_DECIMALS=6 VITE_API_URL= VITE_EXPLORER_URL=https://testnet.bscscan.com
(cd frontend && exec npx vite --host 127.0.0.1 --port 5173 --strictPort) >"$L/site.log" 2>&1 & pids+=($!)
wait_port 5173
echo "Vellfire is running at http://localhost:5173 (logs in .local/). Press Ctrl+C to stop."
wait

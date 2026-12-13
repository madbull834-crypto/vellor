#!/usr/bin/env bash
# Runs the full Vellfire stack on this computer against a private chain.
# Optional: LOCAL_WALLET=0x... gives your own wallet local BNB and test USDT.
set -euo pipefail
cd "$(dirname "$0")/.."
L="$PWD/.local"
for port in 8545 5173; do
  if lsof -tiTCP:$port -sTCP:LISTEN >/dev/null; then echo "Port $port is already in use. Stop that program first."; exit 1; fi
done
rm -rf "$L"; mkdir -p "$L"
pids=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${pids[@]}"; do pkill -P "$pid" 2>/dev/null || true; kill "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT INT TERM
wait_port() { for _ in $(seq 1 120); do nc -z 127.0.0.1 "$1" 2>/dev/null && return; sleep 0.5; done; echo "Port $1 did not start. See $L"; exit 1; }

# Hardhat's public account 0. It overrides the real key in .env for this process only.
export DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
ACCOUNT0=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
export GENESIS_PARTICIPANT=$ACCOUNT0 DEVELOPMENT_FUND_ADDRESS=0xa0Ee7A142d267C1f36714E4a8F75612F20a79720 UPGRADE_OWNER_ADDRESS=$ACCOUNT0
export BSC_TESTNET_RPC_URL=http://127.0.0.1:8545

echo "1/3 Starting the local chain"
(cd contracts && VELLFIRE_LOCAL=1 exec npx hardhat node --hostname 127.0.0.1 --port 8545) >"$L/chain.log" 2>&1 & pids+=($!)
wait_port 8545

echo "2/3 Deploying Vellfire and sample members"
(cd contracts && npx hardhat run scripts/deploy-mock-usdt.ts --network bscTestnet) >"$L/token.log" 2>&1
export USDT_ADDRESS=$(sed -n 's/^USDT_ADDRESS=//p' "$L/token.log")
(cd contracts && npx hardhat run scripts/deploy.ts --network bscTestnet) >"$L/deploy.log" 2>&1
export PROTOCOL_PROXY_ADDRESS=$(sed -n 's/^PROTOCOL_PROXY_ADDRESS=//p' "$L/deploy.log")
[ -n "$PROTOCOL_PROXY_ADDRESS" ] || { cat "$L/deploy.log"; exit 1; }
(cd contracts && npx hardhat run scripts/seed-local.ts --network bscTestnet) 2>&1 | tee "$L/seed.log"

echo "3/3 Starting the site"
export VITE_CHAIN_ID=97 VITE_RPC_URL=$BSC_TESTNET_RPC_URL VITE_PROTOCOL_ADDRESS=$PROTOCOL_PROXY_ADDRESS VITE_GENESIS_SPONSOR=$ACCOUNT0 VITE_TOKEN_DECIMALS=6 VITE_LOGS_RPC_URL=$BSC_TESTNET_RPC_URL VITE_PROTOCOL_START_BLOCK=1 VITE_EXPLORER_URL=https://testnet.bscscan.com
(cd frontend && exec npx vite --host 127.0.0.1 --port 5173 --strictPort) >"$L/site.log" 2>&1 & pids+=($!)
wait_port 5173
echo "Vellfire is running at http://localhost:5173 (logs in .local/). Press Ctrl+C to stop."
wait

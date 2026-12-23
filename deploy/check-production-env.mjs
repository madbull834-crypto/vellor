import { config as loadEnv } from "dotenv";
import { isAddress } from "ethers";

const envFile = process.env.PRODUCTION_ENV_FILE ?? ".env.production";
loadEnv({ path: envFile, quiet: true });

const errors = [];
const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) errors.push(`${name} is required`);
  return value ?? "";
};
const address = (name) => {
  const value = required(name);
  if (value && !isAddress(value)) errors.push(`${name} is not a valid EVM address`);
};

if (required("NODE_ENV") !== "production") errors.push("NODE_ENV must be production");
if (required("VITE_CHAIN_ID") !== "56") errors.push("VITE_CHAIN_ID must be 56 for the mainnet release");
// BSC mainnet USDT (BSC-USD) has 18 decimals; testnet MockUSDT has 6.
if (required("VITE_TOKEN_DECIMALS") !== "18") errors.push("VITE_TOKEN_DECIMALS must be 18 for BSC mainnet USDT");
address("VITE_PROTOCOL_ADDRESS");
address("VITE_GENESIS_SPONSOR");
for (const name of ["VITE_RPC_URL", "VITE_LOGS_RPC_URL"]) {
  const value = required(name);
  if (value && !/^https:\/\//i.test(value)) errors.push(`${name} must use HTTPS`);
}
if (!/^\d+$/.test(required("VITE_PROTOCOL_START_BLOCK"))) errors.push("VITE_PROTOCOL_START_BLOCK must be a block number");
for (const name of ["INDEXER_RPC_URL", "INDEXER_PROTOCOL_ADDRESS", "INDEXER_START_BLOCK"]) required(name);
// The Docker stack runs PostgreSQL itself and builds DATABASE_URL from these.
const password = required("POSTGRES_PASSWORD");
if (password && !/^[A-Za-z0-9]{24,}$/.test(password)) errors.push("POSTGRES_PASSWORD must be at least 24 letters or digits (it is placed in a URL)");
if (required("INDEXER_CHAIN_ID") !== "56") errors.push("INDEXER_CHAIN_ID must be 56 for BSC mainnet");
address("INDEXER_PROTOCOL_ADDRESS");
if (process.env.DEPLOYER_PRIVATE_KEY) errors.push("Remove DEPLOYER_PRIVATE_KEY: the website never needs it");

if (errors.length) {
  console.error(`Production configuration is not ready (${envFile}):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`Production configuration passed: ${envFile}`);

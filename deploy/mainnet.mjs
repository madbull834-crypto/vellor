// Mainnet helper. Reads .env.mainnet (or MAINNET_ENV_FILE) and never prints the private key.
//   node deploy/mainnet.mjs check    validate the settings before deploying
//   node deploy/mainnet.mjs verify   verify the deployed proxy and implementation on BscScan
//   node deploy/mainnet.mjs env      write .env.production for hosting, without the private key
//   node deploy/mainnet.mjs site     build the static website for mainnet into frontend/dist-mainnet
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "dotenv";
import { getAddress, isAddress, Wallet } from "ethers";

const BSC_USDT = "0x55d398326f99059fF775485246999027B3197955";
const envFile = process.env.MAINNET_ENV_FILE ?? ".env.mainnet";
const recordFile = "deployments/bsc-mainnet.json";
const command = process.argv[2];

if (!existsSync(envFile)) fail(`${envFile} not found. Copy .env.mainnet.example to ${envFile} and fill it in.`);
const env = parse(readFileSync(envFile));
const value = (name) => env[name]?.trim() ?? "";

function fail(message) {
  console.error(message);
  process.exit(1);
}

function check() {
  const errors = [];
  const required = (name) => { if (!value(name)) errors.push(`${name} is empty`); return value(name); };
  const address = (name) => {
    const raw = required(name);
    if (raw && !isAddress(raw)) errors.push(`${name} is not a valid address`);
    return raw && isAddress(raw) ? getAddress(raw) : "";
  };
  const https = (name) => { const raw = required(name); if (raw && !/^https:\/\//i.test(raw)) errors.push(`${name} must start with https://`); };

  https("BSC_MAINNET_RPC_URL");
  let deployer = "";
  const key = required("DEPLOYER_PRIVATE_KEY");
  if (key) {
    try { deployer = new Wallet(key.startsWith("0x") ? key : `0x${key}`).address; }
    catch { errors.push("DEPLOYER_PRIVATE_KEY is not a valid private key"); }
  }
  const token = address("USDT_ADDRESS");
  if (token && token !== BSC_USDT) errors.push(`USDT_ADDRESS must be the official BSC-USD ${BSC_USDT}`);
  const development = address("DEVELOPMENT_FUND_ADDRESS");
  const genesis = address("GENESIS_PARTICIPANT");
  const owner = address("UPGRADE_OWNER_ADDRESS");
  const deployerOwns = value("ALLOW_DEPLOYER_OWNER") === "yes";
  if (value("ALLOW_DEPLOYER_OWNER") && !deployerOwns) errors.push("ALLOW_DEPLOYER_OWNER must be empty or exactly yes");
  if (deployerOwns && value("ALLOW_SINGLE_WALLET_OWNER") !== "yes") errors.push("ALLOW_DEPLOYER_OWNER=yes also needs ALLOW_SINGLE_WALLET_OWNER=yes");
  for (const [name, role] of [["DEVELOPMENT_FUND_ADDRESS", development], ["GENESIS_PARTICIPANT", genesis], ["UPGRADE_OWNER_ADDRESS", owner]]) {
    if (name === "UPGRADE_OWNER_ADDRESS" && deployerOwns) continue;
    if (role && deployer && role === deployer) errors.push(`${name} must not be the deployer wallet`);
  }
  if (owner && (owner === development || owner === genesis)) errors.push("UPGRADE_OWNER_ADDRESS must be its own multisig, not the development or genesis wallet");
  if (env.CONFIRM_MAINNET_DEPLOY) errors.push("Remove CONFIRM_MAINNET_DEPLOY from the file; `npm run mainnet:deploy` sets it");
  const allow = value("ALLOW_SINGLE_WALLET_OWNER");
  if (allow && allow !== "yes") errors.push("ALLOW_SINGLE_WALLET_OWNER must be empty or exactly yes");

  if (errors.length) fail(`${envFile} is not ready to deploy:\n- ${errors.join("\n- ")}`);
  const missingHosting = hostingErrors();
  console.log(`${envFile} passed the deploy check.\nDeployer wallet: ${deployer}\nUpgrade owner:   ${owner}${owner === deployer ? " (the deployer wallet itself)" : allow === "yes" ? " (single wallet allowed)" : " (must be a multisig contract)"}`);
  if (owner === deployer) console.log("WARNING: the deployer key in this file will control upgrades and so every USDT in the contract. Keep this file offline and backed up.");
  if (!value("BSCSCAN_API_KEY")) console.log("BSCSCAN_API_KEY is empty: needed later for npm run mainnet:verify.");
  if (missingHosting.length) console.log(`Needed later for npm run mainnet:env:\n- ${missingHosting.join("\n- ")}`);
  console.log("Next: npm run mainnet:rehearse, then npm run mainnet:dry-run.");
}

/** Website, API and indexer settings: not needed to deploy the contract, only to host it.
 * The database runs in the Docker stack, so no database URL is needed here. */
function hostingErrors() {
  const errors = [];
  for (const name of ["VITE_RPC_URL", "VITE_LOGS_RPC_URL", "INDEXER_RPC_URL"]) {
    if (!value(name)) errors.push(`${name} is empty`);
    else if (!/^https:\/\//i.test(value(name))) errors.push(`${name} must start with https://`);
  }
  return errors;
}

function readRecord() {
  if (!existsSync(recordFile)) fail(`${recordFile} not found. Run npm run mainnet:deploy first.`);
  const record = JSON.parse(readFileSync(recordFile, "utf8"));
  if (record.chainId !== 56 || !isAddress(record.proxy) || !Number.isInteger(record.deploymentBlock)) fail(`${recordFile} is incomplete`);
  return record;
}

function verify() {
  const record = readRecord();
  if (!value("BSCSCAN_API_KEY")) fail("BSCSCAN_API_KEY is empty in .env.mainnet");
  const result = spawnSync("npx", ["hardhat", "verify", "--network", "bscMainnet", record.proxy], {
    cwd: "contracts", stdio: "inherit", env: { ...process.env, DEPLOY_ENV_FILE: `../${envFile}` },
  });
  process.exit(result.status ?? 1);
}

function writeHostingEnv() {
  const record = readRecord();
  const errors = hostingErrors();
  if (errors.length) fail(`${envFile} is missing hosting settings:\n- ${errors.join("\n- ")}`);
  // The database password must stay the same once the `vellfire-db` volume holds data, so an
  // existing one is kept. Hex keeps it safe inside the postgresql:// URL.
  const previous = existsSync(".env.production") ? parse(readFileSync(".env.production")) : {};
  const postgresPassword = previous.POSTGRES_PASSWORD?.trim() || randomBytes(24).toString("hex");
  const lines = [
    "# Generated by `npm run mainnet:env` from .env.mainnet and deployments/bsc-mainnet.json.",
    "# Hosting settings only: no private key. Regenerate instead of editing by hand.",
    "NODE_ENV=production",
    "VITE_CHAIN_ID=56",
    `VITE_RPC_URL=${value("VITE_RPC_URL")}`,
    `VITE_LOGS_RPC_URL=${value("VITE_LOGS_RPC_URL")}`,
    "VITE_TOKEN_DECIMALS=18",
    `VITE_PROTOCOL_ADDRESS=${record.proxy}`,
    `VITE_PROTOCOL_START_BLOCK=${record.deploymentBlock}`,
    `VITE_GENESIS_SPONSOR=${record.genesis}`,
    "VITE_EXPLORER_URL=https://bscscan.com",
    `VITE_WALLETCONNECT_PROJECT_ID=${value("VITE_WALLETCONNECT_PROJECT_ID")}`,
    "VITE_API_BASE_URL=/api",
    "# PostgreSQL container. Keep this password: the data volume was created with it.",
    "POSTGRES_USER=vellfire",
    `POSTGRES_PASSWORD=${postgresPassword}`,
    "POSTGRES_DB=vellfire",
    `INDEXER_RPC_URL=${value("INDEXER_RPC_URL")}`,
    "INDEXER_CHAIN_ID=56",
    `INDEXER_PROTOCOL_ADDRESS=${record.proxy}`,
    `INDEXER_START_BLOCK=${record.deploymentBlock}`,
    `INDEXER_CONFIRMATIONS=${value("INDEXER_CONFIRMATIONS") || "12"}`,
    `INDEXER_BATCH_SIZE=${value("INDEXER_BATCH_SIZE") || "1500"}`,
  ];
  if (existsSync(".env.production")) {
    copyFileSync(".env.production", ".env.production.bak");
    console.log("Saved the previous .env.production as .env.production.bak");
  }
  writeFileSync(".env.production", lines.join("\n") + "\n", { mode: 0o600 });
  chmodSync(".env.production", 0o600);
  console.log(`Wrote .env.production${previous.POSTGRES_PASSWORD ? " (kept the existing database password)" : " with a new database password"}.\nNext: npm run production:check, then npm run production:up.`);
}

/** Static site that reads the contract directly (no API or database). Upload frontend/dist-mainnet. */
function buildSite() {
  const record = readRecord();
  const logs = value("VITE_LOGS_RPC_URL") || "https://bsc-rpc.publicnode.com";
  const siteEnv = {
    ...process.env,
    NODE_ENV: "production",
    VITE_CHAIN_ID: "56",
    VITE_RPC_URL: value("VITE_RPC_URL") || "https://bsc-dataseed.bnbchain.org",
    VITE_LOGS_RPC_URL: logs,
    VITE_TOKEN_DECIMALS: "18",
    VITE_PROTOCOL_ADDRESS: record.proxy,
    VITE_PROTOCOL_START_BLOCK: String(record.deploymentBlock),
    VITE_GENESIS_SPONSOR: record.genesis,
    VITE_EXPLORER_URL: "https://bscscan.com",
    VITE_WALLETCONNECT_PROJECT_ID: value("VITE_WALLETCONNECT_PROJECT_ID"),
    // Empty values override the testnet .env files Vite would otherwise load.
    VITE_API_BASE_URL: process.env.SITE_API_BASE_URL ?? "",
    VITE_TEST_TOKEN_ADDRESS: "",
  };
  for (const [cmd, args] of [["npx", ["tsc", "-b"]], ["npx", ["vite", "build", "--outDir", "dist-mainnet", "--emptyOutDir"]]]) {
    const result = spawnSync(cmd, args, { cwd: "frontend", stdio: "inherit", env: siteEnv });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  console.log(`Built frontend/dist-mainnet for ${record.proxy} (chain 56, 18 decimals, events from ${logs}). Upload that folder to the web host.`);
}

if (command === "check") check();
else if (command === "site") buildSite();
else if (command === "verify") verify();
else if (command === "env") writeHostingEnv();
else fail("Usage: node deploy/mainnet.mjs check | verify | env | site");

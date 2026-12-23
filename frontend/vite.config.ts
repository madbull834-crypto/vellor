import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, "..", ""), ...process.env };
  if (command === "build") {
    for (const key of ["VITE_CHAIN_ID", "VITE_RPC_URL", "VITE_PROTOCOL_ADDRESS", "VITE_PROTOCOL_START_BLOCK", "VITE_GENESIS_SPONSOR", "VITE_EXPLORER_URL", "VITE_TOKEN_DECIMALS"]) {
      if (!env[key]?.trim()) throw new Error(`${key} is missing. Copy .env.production.example to .env.production in the repository root, or set it in your host's environment variables, then build again.`);
    }
    if (!["56", "97"].includes(env.VITE_CHAIN_ID)) throw new Error("VITE_CHAIN_ID must be 56 (BSC mainnet) or 97 (BSC testnet)");
    // BSC mainnet USDT (BSC-USD) has 18 decimals; the testnet MockUSDT has 6.
    const decimals = env.VITE_CHAIN_ID === "56" ? "18" : "6";
    if (env.VITE_TOKEN_DECIMALS !== decimals) throw new Error(`VITE_TOKEN_DECIMALS must be ${decimals} for chain ${env.VITE_CHAIN_ID}`);
  }
  return {
    envDir: "..",
    plugins: [react(), tailwindcss()],
    build: { sourcemap: false },
  };
});

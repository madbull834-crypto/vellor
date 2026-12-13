import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, "..", ""), ...process.env };
  if (command === "build") {
    for (const key of ["VITE_CHAIN_ID", "VITE_RPC_URL", "VITE_PROTOCOL_ADDRESS", "VITE_PROTOCOL_START_BLOCK", "VITE_GENESIS_SPONSOR", "VITE_EXPLORER_URL", "VITE_TOKEN_DECIMALS"]) {
      if (!env[key]?.trim()) throw new Error(`${key} is missing. Copy .env.production.example to .env.production in the repository root, or set it in your host's environment variables, then build again.`);
    }
    if (env.VITE_TOKEN_DECIMALS !== "6") throw new Error("The BSC testnet MockUSDT token requires VITE_TOKEN_DECIMALS=6");
  }
  return {
    envDir: "..",
    plugins: [react(), tailwindcss()],
    build: { sourcemap: false },
  };
});

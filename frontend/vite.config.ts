import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, "..", ""), ...process.env };
  if (command === "build" && env.VITE_CHAIN_ID === "97") {
    for (const key of ["VITE_RPC_URL", "VITE_PROTOCOL_ADDRESS", "VITE_PROTOCOL_START_BLOCK", "VITE_GENESIS_SPONSOR", "VITE_EXPLORER_URL", "VITE_TOKEN_DECIMALS"]) {
      if (!env[key]?.trim()) throw new Error(`${key} is required for a BSC testnet frontend build`);
    }
    if (env.VITE_TOKEN_DECIMALS !== "6") throw new Error("The BSC testnet MockUSDT token requires VITE_TOKEN_DECIMALS=6");
  }
  return {
    envDir: "..",
    plugins: [react(), tailwindcss()],
    build: { sourcemap: false },
  };
});

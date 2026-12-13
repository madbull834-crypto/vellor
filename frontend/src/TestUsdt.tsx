import { useEffect } from "react";
import type { Address } from "viem";
import { useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { chainId } from "./config";
import { mockUsdtAbi } from "./contracts/abi";
import { formatToken } from "./utils/format";

/** Official faucet for the BNB that pays testnet network fees. */
export const testBnbUrl = "https://www.bnbchain.org/en/testnet-faucet";

/** Testnet only: mints one entry of valueless MockUSDT to the connected wallet. */
export function TestUsdt({ token, address, amount, disabled = false, className = "", onDone }: { token: Address; address: Address; amount: bigint; disabled?: boolean; className?: string; onDone: () => void }) {
  const mint = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash: mint.data, chainId });
  useEffect(() => { if (receipt.isSuccess) onDone(); }, [receipt.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps
  const failed = mint.error ?? receipt.error;
  const error = !failed ? undefined
    : /user rejected|user denied/i.test(failed.message) ? "You cancelled the request in your wallet."
    : /insufficient funds|gas required exceeds/i.test(failed.message) ? "Your wallet needs a little test BNB to pay the network fee."
    : "The test USDT was not sent. Try again.";
  return <>
    <button className={`pill ${className}`} disabled={disabled || mint.isPending || receipt.isLoading || receipt.isSuccess}
      onClick={() => mint.writeContract({ address: token, abi: mockUsdtAbi, functionName: "mint", args: [address, amount], chainId })}>
      {mint.isPending ? "Confirm in your wallet" : receipt.isLoading ? "Sending test USDT" : receipt.isSuccess ? "Test USDT received" : `Get ${formatToken(amount)} test USDT`}
    </button>
    {error && <p className="jn-error" role="alert">{error}</p>}
  </>;
}

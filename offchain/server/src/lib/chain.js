import { ENV } from '../config.js';

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

async function rpc(method, params) {
  const res = await fetch(ENV.chain.rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

export const chainVerificationEnabled = () => Boolean(ENV.chain.rpcUrl && ENV.chain.depositAddress);

/**
 * Verify an EVM (BEP20/ERC20) USDT transfer to the company deposit address.
 * Returns { ok, amountCents, reason }.
 */
export async function verifyUsdtTransfer(txHash) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) return { ok: false, reason: 'Invalid transaction hash' };
  const receipt = await rpc('eth_getTransactionReceipt', [txHash]);
  if (!receipt) return { ok: false, pending: true, reason: 'Transaction not found yet' };
  if (receipt.status !== '0x1') return { ok: false, reason: 'Transaction failed on chain' };

  const head = parseInt(await rpc('eth_blockNumber', []), 16);
  const confirmations = head - parseInt(receipt.blockNumber, 16) + 1;
  if (confirmations < ENV.chain.minConfirmations) {
    return { ok: false, pending: true, reason: `Waiting for confirmations (${confirmations}/${ENV.chain.minConfirmations})` };
  }

  const to = '0x' + ENV.chain.depositAddress.replace(/^0x/, '').padStart(64, '0');
  let raw = 0n;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== ENV.chain.usdtContract) continue;
    if (log.topics[0] !== TRANSFER_TOPIC || log.topics[2]?.toLowerCase() !== to) continue;
    raw += BigInt(log.data);
  }
  if (raw === 0n) return { ok: false, reason: 'No USDT transfer to the deposit address in this transaction' };
  const amountCents = Number(raw / 10n ** BigInt(ENV.chain.usdtDecimals - 2));
  return { ok: true, amountCents };
}

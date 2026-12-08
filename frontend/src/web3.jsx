import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BrowserProvider, Contract } from 'ethers';
import deployments from './contract/deployments.json';
import planAbi from './contract/SingleLegGlobal.abi.json';
import usdtAbi from './contract/MockUSDT.abi.json';

export const CHAINS = {
  31337: { chainName: 'Hardhat Local', rpcUrls: ['http://127.0.0.1:8545'], nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 } },
  97: { chainName: 'BNB Smart Chain Testnet', rpcUrls: ['https://bsc-testnet-dataseed.bnbchain.org'], nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 }, blockExplorerUrls: ['https://testnet.bscscan.com'] },
  56: { chainName: 'BNB Smart Chain', rpcUrls: ['https://bsc-dataseed.bnbchain.org'], nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 }, blockExplorerUrls: ['https://bscscan.com'] },
};

const Ctx = createContext(null);
export const useWeb3 = () => useContext(Ctx);

export function Web3Provider({ children }) {
  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [signer, setSigner] = useState(null);
  const [owner, setOwner] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const eth = window.ethereum;

  const sync = useCallback(async () => {
    if (!eth) return;
    const provider = new BrowserProvider(eth);
    const [accounts, net] = await Promise.all([eth.request({ method: 'eth_accounts' }), provider.getNetwork()]);
    setChainId(Number(net.chainId));
    setAccount(accounts[0] ? accounts[0].toLowerCase() : null);
    setSigner(accounts[0] ? await provider.getSigner() : null);
  }, [eth]);

  useEffect(() => {
    if (!eth) return;
    sync();
    eth.on?.('accountsChanged', sync);
    eth.on?.('chainChanged', sync);
    return () => {
      eth.removeListener?.('accountsChanged', sync);
      eth.removeListener?.('chainChanged', sync);
    };
  }, [eth, sync]);

  const deployment = chainId ? deployments[chainId] : null;
  const contracts = useMemo(() => {
    if (!signer || !deployment) return {};
    return {
      plan: new Contract(deployment.plan, planAbi, signer),
      usdt: new Contract(deployment.usdt, usdtAbi, signer),
    };
  }, [signer, deployment]);

  useEffect(() => {
    if (!contracts.plan) { setOwner(null); return; }
    contracts.plan.owner().then((o) => setOwner(o.toLowerCase())).catch(() => setOwner(null));
  }, [contracts.plan]);

  const connect = async () => {
    await eth.request({ method: 'eth_requestAccounts' });
    await sync();
  };

  const switchNetwork = async (id) => {
    const hex = `0x${Number(id).toString(16)}`;
    try {
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    } catch (e) {
      if (e.code !== 4902) throw e;
      await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, ...CHAINS[id] }] });
    }
  };

  const value = {
    hasWallet: Boolean(eth), account, chainId, deployment, ...contracts,
    isOwner: Boolean(account && owner && account === owner),
    supportedChains: Object.keys(deployments).map(Number),
    connect, switchNetwork, refreshKey, bump: () => setRefreshKey((k) => k + 1),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Run an async read against the contracts; reruns after every confirmed transaction. */
export function useChain(fn, deps = []) {
  const ctx = useWeb3();
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    if (!ctx.plan) return;
    let live = true;
    fn(ctx)
      .then((data) => live && setState({ data, error: null }))
      .catch((e) => live && setState({ data: null, error: errorText(e) }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.plan, ctx.account, ctx.refreshKey, ...deps]);
  return state;
}

/** Send a transaction, wait for it, then refresh every reader. */
export function useTx() {
  const { bump } = useWeb3();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const send = async (label, fn) => {
    setBusy(true);
    setMsg({ ok: true, text: `${label}: confirm in your wallet…` });
    try {
      const tx = await fn();
      setMsg({ ok: true, text: `${label}: waiting for confirmation…` });
      await tx.wait();
      setMsg({ ok: true, text: `${label}: done` });
      bump();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const Message = () => (msg ? <p className={msg.ok ? 'success' : 'error'}>{msg.text}</p> : null);
  return { busy, send, Message, setMsg };
}

const ERRORS = {
  AlreadyRegistered: 'This wallet is already registered.',
  UnknownSponsor: 'Sponsor address is not registered.',
  NotRegistered: 'This wallet is not registered yet.',
  BelowMinimum: 'Minimum withdrawal is $10.',
  InsufficientBalance: 'Not enough balance.',
  RoyaltyNotDue: 'The next royalty distribution is not due yet.',
  NothingToClaim: 'Nothing to claim yet.',
};

export function errorText(e) {
  const name = e?.revert?.name || e?.info?.error?.data?.message;
  if (name && ERRORS[name]) return ERRORS[name];
  if (e?.code === 'ACTION_REJECTED') return 'Transaction rejected in wallet.';
  return e?.shortMessage || e?.reason || e?.message || 'Transaction failed';
}

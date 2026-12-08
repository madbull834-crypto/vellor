import { useState } from 'react';
import { useChain, useWeb3 } from '../web3.jsx';
import { Card, Loading, Stat, usd, short, isZero } from '../ui.jsx';

const DEPTH = 3;
const price = (L) => 400 * 2 ** (L - 1);

function Node({ nodes, idx, pos, me, onOpen }) {
  const a = nodes[idx];
  const left = 2 * idx + 1;
  return (
    <div className="mnode">
      <button className={`mcell ${isZero(a) ? 'empty' : ''}`} disabled={isZero(a)} onClick={() => onOpen(pos)}>
        <span className="mname">{isZero(a) ? 'open' : a.toLowerCase() === me ? 'you' : short(a)}</span>
        <span className="mpos">#{pos}</span>
      </button>
      {left < nodes.length && (
        <div className="mchildren">
          <Node nodes={nodes} idx={left} pos={pos * 2} me={me} onOpen={onOpen} />
          <Node nodes={nodes} idx={left + 1} pos={pos * 2 + 1} me={me} onOpen={onOpen} />
        </div>
      )}
    </div>
  );
}

export default function Matrix() {
  const { account } = useWeb3();
  const [root, setRoot] = useState(null);
  const s = useChain(async ({ plan, account: a }) => {
    const [user, receipts, wallet, earn] = await Promise.all([plan.users(a), plan.getMatrixReceipts(a), plan.wallets(a), plan.earnings(a)]);
    return { pos: Number(user.matrixPos), level: Number(user.matrixLevel), receipts: receipts.map(Number), hold: wallet.matrixHold, earned: earn.matrix };
  });
  const viewRoot = root || s.data?.pos;
  const tree = useChain(async ({ plan }) => (viewRoot ? plan.getMatrixTree(viewRoot, DEPTH) : null), [viewRoot]);
  if (!s.data) return <Loading state={s} />;
  const d = s.data;

  return (
    <>
      <div className="page-head"><h1>2×2 matrix auto upgrade</h1><p className="muted">Global placement, top to bottom and left to right. The first two receipts at each level pay for your next upgrade.</p></div>
      <div className="stats">
        <Stat label="Matrix level" value={`${d.level} / 12`} />
        <Stat label="Position" value={`#${d.pos.toLocaleString()}`} />
        <Stat label="On hold" value={usd(d.hold)} hint="Waiting to complete an upgrade" />
        <Stat label="Matrix income" value={usd(d.earned)} tone="good" />
      </div>
      <Card title="Level progress">
        <table className="table">
          <thead><tr><th>Level</th><th className="num">Slots</th><th className="num">Upgrade amount</th><th className="num">Received</th><th>Progress</th><th className="num">Withdrawable</th></tr></thead>
          <tbody>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((L) => {
              const got = d.receipts[L];
              const paid = L < 12 ? Math.max(0, got - 2) : got;
              return (
                <tr key={L} className={d.level >= L ? '' : 'dim'}>
                  <td>Level {L}</td><td className="num">{(2 ** L).toLocaleString()}</td><td className="num">{usd(price(L))}</td>
                  <td className="num">{got}</td>
                  <td><div className="bar"><span style={{ width: `${Math.min(100, (got / 2 ** L) * 100)}%` }} /></div></td>
                  <td className="num">{usd(paid * price(L))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Card title="Matrix tree" actions={root && root !== d.pos ? <button className="btn" onClick={() => setRoot(null)}>Back to me</button> : null}>
        <p className="muted small">Click a member to look further down.</p>
        {!tree.data ? <Loading state={tree} /> : <div className="mtree"><Node nodes={tree.data} idx={0} pos={viewRoot} me={account} onOpen={setRoot} /></div>}
      </Card>
    </>
  );
}

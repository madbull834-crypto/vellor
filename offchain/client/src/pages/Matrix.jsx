import { useState } from 'react';
import { Card, Loading, Stat, usd, useApi } from '../lib.jsx';

function Node({ node, onOpen }) {
  return (
    <div className="mnode">
      <button className={`mcell ${node.username ? '' : 'empty'}`} disabled={!node.username} onClick={() => onOpen(node.position)}>
        <span className="mname">{node.username || 'open'}</span>
        <span className="mpos">#{node.position}{node.username ? ` · L${node.level}` : ''}</span>
      </button>
      {node.children.length > 0 && (
        <div className="mchildren">{node.children.map((c) => <Node key={c.position} node={c} onOpen={onOpen} />)}</div>
      )}
    </div>
  );
}

export default function Matrix() {
  const [root, setRoot] = useState(null);
  const m = useApi(`/matrix?depth=3${root ? `&root=${root}` : ''}`);
  if (!m.data) return <Loading state={m} />;
  const d = m.data;
  const totalHeld = d.levels.reduce((a, l) => a + l.held, 0);
  const totalPaid = d.levels.reduce((a, l) => a + l.withdrawable, 0);

  return (
    <>
      <div className="page-head">
        <h1>2×2 matrix auto upgrade</h1>
        <p className="muted">Global placement, top to bottom and left to right. The first two receipts at each level pay for your next upgrade.</p>
      </div>
      <div className="stats">
        <Stat label="Matrix level" value={d.level ? `${d.level} / 12` : '—'} />
        <Stat label="Position" value={d.position ? `#${d.position.toLocaleString()}` : '—'} />
        <Stat label="On hold" value={usd(totalHeld)} hint="Waiting to complete an upgrade" />
        <Stat label="Matrix income" value={usd(totalPaid)} tone="good" />
      </div>

      <Card title="Level progress">
        <table className="table">
          <thead><tr><th>Level</th><th className="num">Slots</th><th className="num">Upgrade amount</th><th className="num">Filled</th><th>Progress</th><th className="num">Held</th><th className="num">Withdrawable</th></tr></thead>
          <tbody>
            {d.levels.map((l) => (
              <tr key={l.level} className={l.reached ? '' : 'dim'}>
                <td>Level {l.level}</td><td className="num">{l.slots.toLocaleString()}</td><td className="num">{usd(l.price)}</td>
                <td className="num">{l.filled.toLocaleString()}</td>
                <td><div className="bar"><span style={{ width: `${Math.min(100, (l.filled / l.slots) * 100)}%` }} /></div></td>
                <td className="num">{usd(l.held)}</td><td className="num">{usd(l.withdrawable)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {d.tree && (
        <Card title="Matrix tree" actions={root && root !== d.position ? <button className="btn" onClick={() => setRoot(null)}>Back to me</button> : null}>
          <p className="muted small">Click a member to view their part of your matrix.</p>
          <div className="mtree"><Node node={d.tree} onOpen={setRoot} /></div>
        </Card>
      )}
    </>
  );
}

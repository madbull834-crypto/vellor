import type { ReactNode } from "react";

export function SiteFooter({ note }: { note: ReactNode }) {
  return <footer className="vf-foot">
    <div className="foot-brand"><img src="/brand/vellfire-mark.svg" alt="" width={56} height={56}/><b>Vellfire</b></div>
    <p>{note}</p>
    <ul><li>Every action settled on BNB Smart Chain</li><li>USDT (BEP-20) for entry and rewards</li><li>Public rules, disclosed upgrades</li></ul>
    <small>© {new Date().getFullYear()} Vellfire · BSC testnet</small>
  </footer>;
}

import type { ReactNode } from "react";

export function SiteFooter({ note }: { note: ReactNode }) {
  return <footer className="vf-foot">
    <div className="foot-brand"><img src="/brand/vellfire-mark.svg" alt="" width={56} height={56}/><b className="v-word">Vellfire<small>Global</small></b></div>
    <p>{note}</p>
    <small>© {new Date().getFullYear()} Vellfire · BSC testnet</small>
  </footer>;
}

import type { ReactNode } from "react";
import { Facebook, Instagram, MessageCircle, Send, Youtube } from "lucide-react";
import { networkName } from "./config";

const socials = [
  { label: "WhatsApp channel", href: "https://whatsapp.com/channel/0029VbEC5r3IN9irLrdA4y3F", Icon: MessageCircle },
  { label: "Telegram", href: "https://t.me/vellfireglobal", Icon: Send },
  { label: "YouTube", href: "https://youtube.com/@vellfireglobal", Icon: Youtube },
  { label: "Facebook", href: "https://www.facebook.com/share/1EPTEddHnW/", Icon: Facebook },
  { label: "Instagram", href: "https://www.instagram.com/invites/contact/?utm_source=ig_contact_invite&utm_medium=copy_link&utm_content=s3nle0t", Icon: Instagram },
];

export function SiteFooter({ note }: { note: ReactNode }) {
  return <footer className="vf-foot">
    <div className="foot-brand"><img src="/brand/vellfire-mark.svg" alt="" width={56} height={56}/><b className="v-word">Vellfire<small>Global</small></b></div>
    <p>{note}</p>
    <nav className="foot-social" aria-label="Vellfire on social media">
      {socials.map(({ label, href, Icon }) => <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}><Icon size={20} aria-hidden="true"/></a>)}
    </nav>
    <small>© {new Date().getFullYear()} Vellfire · {networkName}</small>
  </footer>;
}

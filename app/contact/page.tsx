import type { Metadata } from "next";
import CustomHeader from "@/components/atoms/CustomHeader";
import ContactForm from "@/components/organisms/ContactForm";
import { socialLinks } from "@/lib/config/site";
import { contactConfig, contactTargets } from "@/lib/contact";
import { getContentSnapshot } from "@/lib/content/repository";

export const metadata: Metadata = { title: "お問い合わせ" };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ target?: string | string[] }> }) {
  const { target } = await searchParams;
  const config = contactConfig();
  const options = config ? await getContentSnapshot().then(contactTargets).catch(() => null) : null;
  return <main className="page-container stack">
    <header className="page-header"><CustomHeader>お問い合わせ</CustomHeader><p className="page-lead">内容に合った窓口をご利用ください。</p></header>
    {options && <ContactForm options={options} initial={typeof target === "string" ? target : undefined} />}
    <div className="social-grid">{socialLinks.map((item) => <a key={item.label} href={item.href} target="_blank" rel="noreferrer" aria-label={`${item.label} で問い合わせる（新しいタブ）`}><strong>{item.label}</strong><span>{item.description}</span></a>)}</div>
  </main>;
}

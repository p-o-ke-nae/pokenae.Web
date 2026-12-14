"use client";

import { useRef, useState, type FormEvent } from "react";

type Option = { id: string; label: string };

export default function ContactForm({ options, initial }: { options: Option[]; initial?: string }) {
  const [target, setTarget] = useState(options.some(({ id }) => id === initial) ? initial! : "other");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  const pending = useRef<{ key: string; payload: string } | null>(null);
  const inFlight = useRef(false);
  const matches = options.filter((option) => option.id === target || option.id === "other" || option.label.toLocaleLowerCase("ja").includes(query.trim().toLocaleLowerCase("ja")));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const payload = { target, message: String(fields.get("message") ?? ""), email: String(fields.get("email") ?? ""), website: String(fields.get("website") ?? "") };
    const fingerprint = JSON.stringify(payload);
    if (pending.current?.payload !== fingerprint) pending.current = { key: crypto.randomUUID(), payload: fingerprint };
    inFlight.current = true;
    setBusy(true);
    setOutcome(null);
    try {
      const response = await fetch("/api/contact", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, submissionId: pending.current.key }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok) {
        const problem = await response.json() as { error?: string };
        setOutcome({ ok: false, text: problem.error ?? "送信できませんでした。再試行してください。" });
        return;
      }
      pending.current = null;
      form.reset();
      setOutcome({ ok: true, text: "お問い合わせを受け付けました。" });
    } catch {
      setOutcome({ ok: false, text: "受付結果を確認できませんでした。内容はそのままで再試行してください。" });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit} aria-label="お問い合わせフォーム">
    <fieldset disabled={busy} className="stack" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <label htmlFor="contact-query">ツール・記事を検索</label>
      <input id="contact-query" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <label htmlFor="contact-target">お問い合わせ対象</label>
      <select id="contact-target" value={target} onChange={(e) => setTarget(e.target.value)}>
        {matches.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
      <label htmlFor="contact-message">お問い合わせ内容（必須）</label>
      <textarea id="contact-message" name="message" required maxLength={4000} rows={6} />
      <label htmlFor="contact-email">返信先メールアドレス（任意）</label>
      <input id="contact-email" name="email" type="email" autoComplete="email" maxLength={254} />
      <div hidden><label>ウェブサイト<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <p>入力内容はお問い合わせへの対応のため非公開のチケットに保存します。パスワードなどの秘密情報は入力しないでください。</p>
      <div><button className="button-link" type="submit">{busy ? "送信中…" : "送信する"}</button></div>
    </fieldset>
    {outcome && <p role={outcome.ok ? "status" : "alert"}>{outcome.text}</p>}
  </form>;
}

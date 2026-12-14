"use client";

import { useRef, useState, type FormEvent } from "react";
import CustomButton from "@/components/atoms/CustomButton";
import CustomComboBox from "@/components/atoms/CustomComboBox";
import CustomLabel from "@/components/atoms/CustomLabel";
import CustomMessageArea from "@/components/atoms/CustomMessageArea";
import CustomTextArea from "@/components/atoms/CustomTextArea";
import CustomTextBox from "@/components/atoms/CustomTextBox";
import styles from "./ContactForm.module.css";

type Option = { id: string; label: string };

export default function ContactForm({ options, initial }: { options: Option[]; initial?: string }) {
  const defaultTarget = options.find(({ id }) => id === initial)?.id ?? "";
  const [target, setTarget] = useState(defaultTarget);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  const pending = useRef<{ key: string; payload: string } | null>(null);
  const inFlight = useRef(false);
  const normalized = query.trim().toLocaleLowerCase("ja");
  const filtered = options.filter(({ id, label }) => id !== "other" && label.toLocaleLowerCase("ja").includes(normalized));
  const matches = options.filter((option) => option.id === target || option.id === "other" || filtered.includes(option));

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
      setTarget(defaultTarget);
      setQuery("");
      setOutcome({ ok: true, text: "お問い合わせを受け付けました。" });
    } catch {
      setOutcome({ ok: false, text: "受付結果を確認できませんでした。内容はそのままで再試行してください。" });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form className={styles.panel} onSubmit={submit} aria-labelledby="contact-form-title">
      <header>
        <h2 id="contact-form-title">フォームで問い合わせる</h2>
        <p className={styles.hint}>お問い合わせ先を選び、内容を入力してください。</p>
      </header>
      <fieldset disabled={busy} className={styles.fields}>
        <div className={styles.field}>
          <CustomLabel htmlFor="contact-target" className={styles.label}>
            お問い合わせ対象 <span className={styles.required}>必須</span>
          </CustomLabel>
          <CustomComboBox id="contact-target" className={styles.control} placeholder="対象を選択してください"
            value={target} onChange={(e) => setTarget(e.target.value)} aria-describedby="contact-target-hint" required>
            {matches.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </CustomComboBox>
          <p id="contact-target-hint" className={styles.hint}>サイト全体や該当する項目がない場合は「その他」を選んでください。</p>
          <details className={styles.search}>
            <summary>ツール・記事の名前で絞り込む</summary>
            <div className={styles.field}>
              <CustomLabel htmlFor="contact-query" className={styles.label}>ツール・記事名</CustomLabel>
              <CustomTextBox id="contact-query" className={styles.control} type="search" autoComplete="off" enterKeyHint="search"
                placeholder="例：BlinkObserverTool" value={query} aria-describedby="contact-query-hint"
                onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault();
                }} />
              <p id="contact-query-hint" className={styles.hint} aria-live="polite">
                {query.trim() ? (filtered.length ? "候補 " + filtered.length + " 件。上の選択欄から選べます。" : "一致する項目がありません。検索語を変えるか「その他」を選んでください。") : "入力すると上の選択肢を絞り込めます。"}
              </p>
            </div>
          </details>
        </div>
        <div className={styles.field}>
          <CustomLabel htmlFor="contact-message" className={styles.label}>
            お問い合わせ内容 <span className={styles.required}>必須</span>
          </CustomLabel>
          <CustomTextArea id="contact-message" name="message" className={styles.control} required maxLength={4000} rows={4}
            placeholder="質問や気づいたことを入力" aria-describedby="contact-message-hint" />
          <p id="contact-message-hint" className={styles.hint}>不具合の場合は、何をしたときにどうなったかも教えてください。</p>
        </div>
        <div className={styles.field}>
          <CustomLabel htmlFor="contact-email" className={styles.label}>
            返信先メールアドレス <span className={styles.optional}>任意</span>
          </CustomLabel>
          <CustomTextBox id="contact-email" name="email" className={styles.control} type="email" autoComplete="email"
            inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} placeholder="name@example.com"
            aria-describedby="contact-email-hint" />
          <p id="contact-email-hint" className={styles.hint}>返信を希望する場合に入力してください。</p>
        </div>
        <div hidden><label>ウェブサイト<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <p className={styles.privacy}>送信内容は非公開のチケットに保存されます。パスワードなどの秘密情報は入力しないでください。</p>
        <CustomButton className={styles.submit} type="submit" variant="accent" fullWidth
          isLoading={busy} loadingLabel="送信中…">問い合わせを送信</CustomButton>
      </fieldset>
      {outcome && <CustomMessageArea variant={outcome.ok ? "success" : "error"}>{outcome.text}</CustomMessageArea>}
    </form>
  );
}

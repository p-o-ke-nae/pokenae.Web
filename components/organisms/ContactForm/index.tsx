"use client";

import { useRef, useState, type FormEvent } from "react";
import CustomButton from "@/components/atoms/CustomButton";
import CustomComboBox from "@/components/atoms/CustomComboBox";
import CustomLabel from "@/components/atoms/CustomLabel";
import CustomMessageArea from "@/components/atoms/CustomMessageArea";
import CustomTextArea from "@/components/atoms/CustomTextArea";
import CustomTextBox from "@/components/atoms/CustomTextBox";
import styles from "./ContactForm.module.css";

import type { ContactCategory, ContactTarget } from "@/lib/contact";

const categories = [
  { value: "tool", label: "ツール" },
  { value: "app", label: "Webアプリ" },
  { value: "post", label: "記事" },
  { value: "other", label: "その他" },
] as const;

export default function ContactForm({ options, initial }: { options: ContactTarget[]; initial?: string }) {
  const initialOption = options.find(({ id }) => id === initial);
  const defaultTarget = initialOption?.id ?? "";
  const defaultCategory = initialOption?.category ?? "";
  const [category, setCategory] = useState<ContactCategory | "">(defaultCategory);
  const [target, setTarget] = useState(defaultTarget);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  const pending = useRef<{ key: string; payload: string } | null>(null);
  const inFlight = useRef(false);
  const normalized = query.trim().toLocaleLowerCase("ja");
  const categoryOptions = options.filter((option) => option.category === category);
  const filtered = categoryOptions.filter(({ name }) => name.toLocaleLowerCase("ja").includes(normalized));
  const matches = categoryOptions.filter((option) => option.id === target || filtered.includes(option));
  const categoryName = categories.find(({ value }) => value === category)?.label;
  const chooseTarget = category !== "" && category !== "other";


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !target) return;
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
      setCategory(defaultCategory);
      setTarget(defaultTarget);
      setQuery("");
      setSearchOpen(false);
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
        <p className={styles.hint}>まず種類を選び、内容を入力してください。</p>
      </header>
      <fieldset disabled={busy} className={styles.fields}>
        <div className={styles.field}>
          <CustomLabel htmlFor="contact-category" className={styles.label}>
            お問い合わせの種類 <span className={styles.required}>必須</span>
          </CustomLabel>
          <CustomComboBox id="contact-category" className={styles.control} placeholder="種類を選択してください"
            value={category} onChange={(e) => {
              const next = categories.find(({ value }) => value === e.target.value)?.value ?? "";
              setCategory(next);
              setTarget(next === "other" ? "other" : "");
              setQuery("");
              setSearchOpen(false);
            }} aria-describedby="contact-category-hint" required>
            {categories.map(({ value, label }) => (
              <option key={value} value={value} disabled={!options.some(({ category }) => category === value)}>{label}</option>
            ))}
          </CustomComboBox>
          <p id="contact-category-hint" className={styles.hint}>サイト全体や該当する対象がない場合は「その他」を選んでください。</p>
        </div>
        {chooseTarget && (
          <div key={category} className={styles.field}>
            <CustomLabel htmlFor="contact-target" className={styles.label}>
              対象の{categoryName} <span className={styles.required}>必須</span>
            </CustomLabel>
            <CustomComboBox id="contact-target" className={styles.control} placeholder={categoryName + "を選択してください"}
              value={target} onChange={(e) => setTarget(e.target.value)} required>
              {matches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </CustomComboBox>
            {categoryOptions.length > 1 && (
              <div className={styles.search}>
                <CustomButton type="button" variant="ghost" className={styles.searchToggle} aria-expanded={searchOpen}
                  aria-controls="contact-search" onClick={() => {
                    if (searchOpen) setQuery("");
                    setSearchOpen(!searchOpen);
                  }}>
                  {searchOpen ? "絞り込みを閉じる" : "名前で絞り込む"}
                </CustomButton>
                <div id="contact-search" className={styles.field} hidden={!searchOpen}>
                  <CustomLabel htmlFor="contact-query" className={styles.label}>{categoryName}の名前</CustomLabel>
                  <CustomTextBox id="contact-query" className={styles.control} type="search" autoComplete="off" enterKeyHint="search"
                    placeholder="名前の一部を入力" value={query} aria-describedby="contact-query-hint"
                    onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault();
                    }} />
                  <p id="contact-query-hint" className={styles.hint} aria-live="polite">
                    {query.trim() ? (filtered.length ? "候補 " + filtered.length + " 件。上の選択欄から選べます。" : "一致する項目がありません。名前を変えてお試しください。") : "入力すると上の選択肢を絞り込めます。"}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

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

"use client";

import { useId, useState } from "react";

type RepositoryInfo = { repository: string; name: string; description: string | null; readmeUrl: string | null };

export function RepositoryImport({ repository, onImport }: { repository: string; onImport: (info: RepositoryInfo) => void }) {
  const id = useId();
  const [url, setUrl] = useState(repository ? `https://github.com/${repository}` : "");
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState<RepositoryInfo | null>(null);
  const [error, setError] = useState("");
  async function loadRepository() {
    setPending(true);
    setError("");
    setInfo(null);
    try {
      const response = await fetch(`/api/content/config/tool-repository?url=${encodeURIComponent(url)}`);
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        setError(result.error ?? "GitHub リポジトリを取得できませんでした。");
        return;
      }
      const result = await response.json() as RepositoryInfo;
      onImport(result);
      setInfo(result);
    } catch {
      setError("GitHub リポジトリを取得できませんでした。");
    } finally {
      setPending(false);
    }
  }

  return <div className="stack tool-editor__wide">
    <label htmlFor={id}>公開 GitHub リポジトリ URL</label>
    <div>
      <input id={id} type="url" value={url} onChange={(event) => { setUrl(event.currentTarget.value); setInfo(null); }} placeholder="https://github.com/owner/repository" />
      <button type="button" onClick={loadRepository} disabled={pending || !url.trim()}>{pending ? "確認中…" : "GitHub から取り込む"}</button>
    </div>
    {repository && <p>登録先: {repository}</p>}
    {info && <p role="status">公開リポジトリを確認しました。 {info.readmeUrl ? <a href={info.readmeUrl} target="_blank" rel="noreferrer">README を開く</a> : "README は取得できませんでした。"}</p>}
    {error && <p role="alert">{error}</p>}
    <p>Windows アプリは同じリポジトリの安定版 Release、ライブラリは同じリポジトリの公開 Packages を案内します。</p>
  </div>;
}

'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Post, TagDefinition } from "@/lib/content/types";
import type { PostWriteRequest } from "@/lib/content/schemas";
import {
  collectMarkdownImagePaths,
  createMarkdownImageLinkFromPath,
  createPastedImageFile,
  createUploadedImageFile,
  insertMarkdownAtSelection,
  toPostImagePath,
  validatePostImageFiles,
} from "@/lib/content/markdown-paste";
import { deletePostDraft, readPostDraft, writePostDraft, type PostDraft } from "@/lib/content/post-editor-draft";
import { formatPostSelection, type PostFormat } from "@/lib/content/post-editor-format";
import SafeMarkdown from "@/components/organisms/SafeMarkdown";
import TagPicker from "@/components/molecules/TagPicker";
import MarkdownImagePicker, { type MarkdownImageCandidate } from "@/components/molecules/MarkdownImagePicker";
import { resolveRepositoryReference, type RepositoryMarkdownContext } from "@/lib/tools/readme-urls";
import { normalizePostPublishedAt, toJapanDateInputValue } from "@/lib/content/post-publication";

const blank: Post = { slug: "", title: "", summary: "", publishedAt: normalizePostPublishedAt(toJapanDateInputValue()), status: "draft", category: "blog", tags: [], relatedTags: [], priority: 0, showInPickup: false, body: "" };
type PendingImage = {
  file: File;
  path: string;
  previewUrl: string;
};

type PostEditorProps = {
  initial?: Post;
  baseRevision: PostWriteRequest["baseRevision"];
  pullRequestNumber?: number;
  initialTagDefinitions: TagDefinition[];
  repositoryContext?: RepositoryMarkdownContext;
};

function normalizePost(post: Post): Post {
  return {
    ...post,
    priority: post.priority ?? 0,
  };
}

export default function PostEditor({ initial = blank, baseRevision, pullRequestNumber, initialTagDefinitions, repositoryContext }: PostEditorProps) {
  const normalizedInitial = useMemo<Post>(() => ({
    ...normalizePost(initial),
    changeNote: initial.title ? `${initial.title}${initial.slug ? "を更新しました" : "を追加しました"}` : "",
  }), [initial]);
  const [post, setPost] = useState(normalizedInitial);
  const [tagDefinitions, setTagDefinitions] = useState(initialTagDefinitions);
  const [skipInfo, setSkipInfo] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [availableDraft, setAvailableDraft] = useState<PostDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [view, setView] = useState<"split" | "write" | "preview">("split");
  const draftQueue = useRef<Promise<unknown>>(Promise.resolve());
  const dirtyRef = useRef(false);
  const draftGenerationRef = useRef(0);
  const savedGenerationRef = useRef(0);
  const settingsRef = useRef<HTMLDetailsElement>(null);
  const submittingRef = useRef(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const generatedChangeNoteRef = useRef(normalizedInitial.changeNote);
  const changeNoteEditedRef = useRef(false);
  const draftStorageKey = "pokenae.post-editor." + (initial.slug || "new") + (pullRequestNumber ? ".pr-" + pullRequestNumber : "");
  const previewUrlsRef = useRef(new Set<string>());

  useEffect(() => {
    const previewUrls = previewUrlsRef.current;
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.clear();
    };
  }, []);

  const referencedImagePaths = useMemo(() => collectMarkdownImagePaths(post.body), [post.body]);
  const localImages = useMemo(
    () => Object.fromEntries(pendingImages.map((image) => [image.path, image.previewUrl])),
    [pendingImages],
  );
  const imageCandidates = useMemo<MarkdownImageCandidate[]>(() => {
    const pendingPaths = new Set(pendingImages.map((image) => image.path));
    return [
      ...pendingImages.map((image) => ({ path: image.path, previewUrl: image.previewUrl, label: image.path.slice("./images/".length), pending: true })),
      ...referencedImagePaths
        .filter((path) => !pendingPaths.has(path))
        .map((path) => ({ path, previewUrl: resolveRepositoryReference(path, repositoryContext, "image"), label: path.slice("./images/".length), pending: false })),
    ];
  }, [pendingImages, referencedImagePaths, repositoryContext]);
  const attachedImages = pendingImages.filter((image) => referencedImagePaths.includes(image.path));

  useEffect(() => {
    let cancelled = false;
    void readPostDraft(draftStorageKey).then((draft) => {
      if (!cancelled && draft) setAvailableDraft(draft);
    }).catch(() => {
      if (!cancelled) setDraftError(true);
    }).finally(() => {
      if (!cancelled) setDraftReady(true);
    });
    return () => { cancelled = true; };
  }, [draftStorageKey]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    draftGenerationRef.current += 1;
    setDraftSavedAt(null);
  }, []);

  const persistDraft = useCallback(() => {
    if (!dirtyRef.current || !draftReady || availableDraft) return Promise.resolve();
    const savedAt = new Date().toISOString();
    const generation = draftGenerationRef.current;
    const draft = { version: 4, savedAt, post, tagDefinitions, skipInfo,
      images: pendingImages.map(({ file, path }) => ({ file, path })) };
    const task = draftQueue.current.catch(() => undefined).then(() => writePostDraft(draftStorageKey, draft));
    draftQueue.current = task;
    return task.then(() => {
      if (dirtyRef.current && draftGenerationRef.current === generation) {
        savedGenerationRef.current = generation;
        setDraftSavedAt(savedAt);
        setDraftError(false);
      }
    }, () => setDraftError(true));
  }, [draftReady, availableDraft, post, tagDefinitions, skipInfo, pendingImages, draftStorageKey]);

  useEffect(() => {
    if (!dirtyRef.current || !draftReady || availableDraft) return;
    const timer = window.setTimeout(() => void persistDraft(), 500);
    return () => window.clearTimeout(timer);
  }, [draftReady, availableDraft, persistDraft]);

  useEffect(() => {
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (dirtyRef.current && draftGenerationRef.current !== savedGenerationRef.current) event.preventDefault();
    }
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, []);

  function handleTitleChange(title: string) {
    const suffix = initial.slug ? "を更新しました" : "を追加しました";
    setPost((current) => {
      const nextChangeNote = title ? `${title}${suffix}` : "";
      const changeNote = !changeNoteEditedRef.current && current.changeNote === generatedChangeNoteRef.current
        ? nextChangeNote
        : current.changeNote;
      generatedChangeNoteRef.current = nextChangeNote;
      return { ...current, title, changeNote };
    });
  }

  function clearDraft() {
    dirtyRef.current = false;
    const task = draftQueue.current.catch(() => undefined).then(() => deletePostDraft(draftStorageKey));
    draftQueue.current = task;
    void task.catch(() => setDraftError(true));
    setAvailableDraft(null);
    setDraftSavedAt(null);
  }

  function restoreDraft() {
    if (!availableDraft) return;
    markDirty();
    setPost(normalizePost(availableDraft.post));
    setTagDefinitions(availableDraft.tagDefinitions);
    setSkipInfo(availableDraft.skipInfo ?? false);
    setPendingImages((availableDraft.images ?? []).map(({ file, path }) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      return { file, path, previewUrl };
    }));
    const suffix = initial.slug ? "を更新しました" : "を追加しました";
    const generatedDraftNote = availableDraft.post.title ? `${availableDraft.post.title}${suffix}` : "";
    changeNoteEditedRef.current = availableDraft.post.changeNote !== generatedDraftNote;
    generatedChangeNoteRef.current = generatedDraftNote;
    setAvailableDraft(null);
    setMessage(availableDraft.version === 3
      ? "以前の下書きを復元しました。当時保存されなかった画像は、必要に応じて追加し直してください。"
      : "画像を含む下書きを復元しました。");
  }

  const addImages = useCallback((files: File[], prepare: (file: File) => File) => {
    const { valid, message: validationMessage } = validatePostImageFiles(files);
    if (validationMessage) setMessage(validationMessage);
    const prepared = valid.map((file) => {
      const renamed = prepare(file);
      const previewUrl = URL.createObjectURL(renamed);
      previewUrlsRef.current.add(previewUrl);
      return { file: renamed, path: toPostImagePath(renamed.name), previewUrl };
    });
    if (prepared.length) {
      markDirty();
      setPendingImages((current) => [...current, ...prepared]);
    }
    return prepared;
  }, [markDirty]);

  function insertAtCursor(markdown: string, selected?: [number, number]) {
    markDirty();
    const textarea = bodyRef.current;
    const selectionStart = textarea?.selectionStart ?? post.body.length;
    const selectionEnd = textarea?.selectionEnd ?? selectionStart;
    setPost((current) => ({ ...current, body: insertMarkdownAtSelection(current.body, selectionStart, selectionEnd, markdown) }));
    window.requestAnimationFrame(() => {
      const cursor = selectionStart + markdown.length;
      textarea?.focus();
      textarea?.setSelectionRange(selected ? selectionStart + selected[0] : cursor, selected ? selectionStart + selected[1] : cursor);
    });
  }

  function removePendingImage(path: string) {
    markDirty();
    setPendingImages((current) => current.filter((image) => {
      if (image.path !== path) return true;
      URL.revokeObjectURL(image.previewUrl);
      previewUrlsRef.current.delete(image.previewUrl);
      return false;
    }));
  }

  function handleEditorPaste(event: React.ClipboardEvent<HTMLFormElement>) {
    const images = Array.from(event.clipboardData.items)
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);
    if (images.length === 0) return;

    event.preventDefault();
    const prepared = addImages(images, (file) => createPastedImageFile(file));
    if (prepared.length === 0) return;
    if (event.target === bodyRef.current) {
      insertAtCursor(prepared.map((image) => createMarkdownImageLinkFromPath(image.path)).join("\n"));
    } else {
      setMessage(`画像 ${prepared.length}件を候補に追加しました。「画像を挿入」から本文に挿入できます。`);
    }
  }

  function insertFormat(kind: PostFormat) {
    const editor = bodyRef.current;
    const start = editor?.selectionStart ?? post.body.length;
    const end = editor?.selectionEnd ?? start;
    const { prefix, text, suffix } = formatPostSelection(kind, post.body.slice(start, end));
    const block = kind === "heading" || kind === "list" || kind === "code";
    const startLine = block && start > 0 && post.body[start - 1] !== "\n" ? "\n" : "";
    const endLine = block && end < post.body.length && post.body[end] !== "\n" ? "\n" : "";
    const before = startLine + prefix;
    const first = kind === "link" && start !== end ? before.length + text.length + 2 : before.length;
    const last = kind === "link" && start !== end ? first + "https://example.com".length : first + text.length;
    insertAtCursor(before + text + suffix + endLine, [first, last]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || availableDraft || !draftReady) return;
    if (!post.body.trim()) { setView("write"); setMessage("本文を入力してください。"); window.requestAnimationFrame(() => bodyRef.current?.focus()); return; }
    submittingRef.current = true;
    setSaving(true); setMessage("");
    try {
    const { body, ...frontmatter } = post;
    const payload = { baseRevision, post: frontmatter, body } satisfies PostWriteRequest;
    const form = new FormData(event.currentTarget);
    form.set("post", JSON.stringify(payload.post));
    form.set("body", payload.body);
    form.set("baseRevision", payload.baseRevision);
    form.set("tagDefinitions", JSON.stringify(tagDefinitions));
    form.set("skipInfo", String(skipInfo));
    attachedImages.forEach(({ file }) => form.append("images", file, file.name));
    const response = pullRequestNumber
      ? await fetch(`/api/content/posts/pull-requests/${pullRequestNumber}`, { method: "PUT", body: form })
      : await fetch("/api/content/posts", { method: "POST", body: form });
    const data = await response.json() as { code?: string; error?: string; pullRequestUrl?: string };
    if (response.ok) clearDraft();
    setMessage(response.ok
      ? pullRequestNumber ? "公開申請の Pull Request を更新しました。" : "公開申請の Pull Request を作成しました: " + data.pullRequestUrl
      : data.code === "CONTENT_CONFLICT"
        ? "公開内容が更新されています。編集中の内容は残っています。下書きの保存を確認してから再読込し、復元して差分を確認してください。"
        : data.error ?? "保存に失敗しました。入力内容を残したまま再試行できます。");
    if (data.code === "CONTENT_CONFLICT") await persistDraft();
    } catch {
      setMessage("通信に失敗しました。入力内容を残したまま再試行できます。");
      await persistDraft();
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  }
  return <form className="post-editor" onSubmit={submit} onPaste={handleEditorPaste} onChangeCapture={markDirty}
    onInvalidCapture={(event) => { if (settingsRef.current?.contains(event.target as Node)) settingsRef.current.open = true; }}>
    {availableDraft && <div className="post-editor__draft" role="status">
      <p>前回の下書き（{new Date(availableDraft.savedAt).toLocaleString("ja-JP")}）があります。</p>
      <div className="post-editor__draft-actions">
        <button type="button" onClick={restoreDraft}>復元</button>
        <button type="button" onClick={clearDraft}>破棄</button>
      </div>
    </div>}
    <fieldset disabled={saving || !!availableDraft || !draftReady} className="post-editor__fields">
    <label>タイトル<input required value={post.title} onChange={(event) => handleTitleChange(event.target.value)} /></label>
    <div className="post-editor__modes" role="group" aria-label="表示モード">
      {([["write", "執筆"], ["split", "左右に並べる"], ["preview", "プレビュー"]] as const).map(([mode, label]) => <button type="button" key={mode} aria-pressed={view === mode} onClick={() => setView(mode)}>{label}</button>)}
    </div>
    <div className="post-editor__workspace" data-view={view}>
      <div className="post-editor__body-field" hidden={view === "preview"}>
        <div className="post-editor__toolbar">
          <label htmlFor={`${draftStorageKey}-body`}>Markdown本文</label>
          <div className="post-editor__format" role="group" aria-label="Markdown書式">
            {([["heading", "見出し"], ["bold", "太字"], ["list", "箇条書き"], ["link", "リンク"], ["code", "コード"]] as const).map(([format, label]) => <button key={format} type="button" onClick={() => insertFormat(format)}>{label}</button>)}
          </div>
          <MarkdownImagePicker
            candidates={imageCandidates}
            disabled={saving}
            onInsert={(path, alt) => insertAtCursor(createMarkdownImageLinkFromPath(path, alt))}
            onFilesSelected={(files) => {
              const prepared = addImages(files, (file) => createUploadedImageFile(file));
              if (prepared.length) setMessage(`画像 ${prepared.length}件を候補に追加しました。`);
            }}
            onRemove={removePendingImage}
          />
        </div>
        <textarea id={`${draftStorageKey}-body`} ref={bodyRef} className="post-editor__body" aria-required="true" value={post.body} onChange={(event) => setPost({ ...post, body: event.target.value })} />
        <p className="post-editor__hint post-editor__hint--flush">画像は本文へ貼り付けるとその位置に挿入されます。「画像を挿入」から端末の画像を追加し、候補を選んで挿入することもできます。</p>
      </div>
      <section aria-label="プレビュー" className="post-editor__preview" hidden={view === "write"}><header className="page-header"><p className="post-editor__hint post-editor__hint--flush">公開ページのプレビュー</p><h2>{post.title || "無題の記事"}</h2>{post.summary && <p className="page-lead">{post.summary}</p>}</header><SafeMarkdown source={post.body} allowedEmbed={post.category === "showcase" ? post.embed?.component : undefined} repositoryContext={repositoryContext} localImages={localImages} /></section>
    </div>
    {pendingImages.length > 0 && <p role="status">本文で参照している画像 {attachedImages.length}件を保存時に添付します（候補 {pendingImages.length}件）。</p>}
    <details ref={settingsRef} className="post-editor__settings">
      <summary>記事設定・公開設定</summary>
    <label>slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={post.slug} onChange={(event) => setPost({ ...post, slug: event.target.value })} /></label>
    <label>概要<textarea required value={post.summary} onChange={(event) => setPost({ ...post, summary: event.target.value })} /></label>
    <div className="post-editor__row"><label>公開日<input type="date" required value={post.publishedAt.slice(0, 10)} onChange={(event) => setPost({ ...post, publishedAt: event.target.value ? normalizePostPublishedAt(event.target.value) : "" })} /></label><label>状態<select value={post.status} onChange={(event) => setPost({ ...post, status: event.target.value as Post["status"] })}><option value="draft">下書き</option><option value="published">公開</option></select></label></div>
    <label>表示優先度<input type="number" min="0" step="1" value={post.priority} onChange={(event) => setPost({ ...post, priority: Number(event.target.value || 0) })} /></label>
    <p className="post-editor__hint">大きい値ほど先に表示されます。既定値は 0 です。通常運用では 0 のままで問題ありません。</p>
    <label>カテゴリ<input required value={post.category} onChange={(event) => setPost({ ...post, category: event.target.value })} /></label>
    <TagPicker
      tags={tagDefinitions}
      selectedIds={post.tags}
      onTagsChange={(tags) => { markDirty(); setTagDefinitions(tags); }}
      onSelectedIdsChange={(tags) => { markDirty(); setPost((current) => ({ ...current, tags })); }}
    />
    <label>変更概要<input value={post.changeNote ?? ""} onChange={(event) => { changeNoteEditedRef.current = true; setPost({ ...post, changeNote: event.target.value }); }} /></label>
    <label className="post-editor__check"><input type="checkbox" checked={skipInfo} onChange={(event) => setSkipInfo(event.target.checked)} />INFOに表示しない</label>
    <label className="post-editor__check"><input type="checkbox" checked={post.showInPickup} onChange={(event) => setPost({ ...post, showInPickup: event.target.checked })} />PICKUPに表示</label>
    </details>
    <div className="post-editor__publish"><button type="submit" disabled={saving || !!availableDraft || !draftReady}>{saving ? "保存中…" : pullRequestNumber ? "公開申請を更新" : "公開申請を作成"}</button><p className="post-editor__hint">GitHub の Pull Request を作成・更新します。この操作だけでは公開されません。</p></div>
    </fieldset>
    {draftError && <p role="alert">この端末に下書きを保存できません。画面を閉じる前に本文と画像を別に控えてください。</p>}
    {draftSavedAt && <p className="post-editor__draft-status" role="status">下書きを保存しました（{new Date(draftSavedAt).toLocaleTimeString("ja-JP")}）。</p>}
    {message && <p role="status" className="notice">{message}</p>}
    <style>{`
      .post-editor,.post-editor__fields { display:grid; gap:1rem; }
      .post-editor__fields { border:0; padding:0; margin:0; min-width:0; }
      .post-editor__modes,.post-editor__format { display:flex; flex-wrap:wrap; gap:.35rem; }
      .post-editor__settings { border:1px solid var(--color-base-70); padding:.75rem; border-radius:.25rem; }
      .post-editor__settings summary { cursor:pointer; font-weight:700; }
      .post-editor__settings[open] > :not(summary) { margin-top:.75rem; }
      .post-editor__publish { display:grid; gap:.75rem; justify-items:start; }
      .post-editor__workspace:not([data-view="split"]) { grid-template-columns:1fr; }
      .post-editor [hidden] { display:none!important; }
      .post-editor label { display:grid; gap:.3rem; font-weight:700; }
      .post-editor input,.post-editor textarea,.post-editor select { width:100%; min-height:44px; padding:.55rem; border:1px solid var(--color-base-70-dark); border-radius:.25rem; background:#fff; color:var(--foreground); }
      .post-editor__body { min-height:380px!important; font-family:var(--font-geist-mono),monospace; }
      .post-editor__workspace { display:grid; grid-template-columns:1fr 1fr; gap:1rem; align-items:start; }
      .post-editor__preview { min-width:0; min-height:430px; padding:1rem; border:1px solid var(--color-base-70); background:#fff; }
      .post-editor__row { display:grid; grid-template-columns:1fr 1fr; gap:1rem; }
      .post-editor__check { display:flex!important; align-items:center; grid-template-columns:auto 1fr; }
      .post-editor__check input { width:auto; }
      .post-editor__draft { display:grid; gap:.5rem; padding:.75rem; border:1px solid var(--color-accent-25-strong); background:color-mix(in srgb, var(--color-accent-25-strong) 10%, white); }
      .post-editor__draft-actions { display:flex; gap:.5rem; align-items:center; }
      .post-editor__draft-actions button { min-height:44px; padding:.5rem .75rem; border:1px solid var(--color-base-70-dark); border-radius:.25rem; background:#fff; color:var(--foreground); }
      .post-editor__draft-status { margin:0; color:var(--color-base-70-dark); font-size:.875rem; }
      .post-editor__hint { margin:-.5rem 0 0; color:var(--color-base-70-dark); font-size:.875rem; }
      .post-editor__hint--flush { margin:0; }
      .post-editor__body-field { display:grid; gap:.3rem; min-width:0; }
      .post-editor__toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.5rem; }
      .post-editor button { min-height:48px; border:0; border-radius:.3rem; background:var(--color-accent-25-strong); color:#fff; font-weight:700; }
      .post-editor__format button,.post-editor__modes button { min-height:44px; padding:.3rem .55rem; border:1px solid var(--color-base-70-dark); color:var(--foreground); background:#fff; }
      .post-editor__modes button[aria-pressed="true"] { background:var(--color-accent-25-strong); color:#fff; }
      @media(max-width:760px){.post-editor__row,.post-editor__workspace{grid-template-columns:1fr}}
    `}</style>
  </form>;
}

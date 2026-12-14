import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { releaseManifestSchema, type ReleaseManifest } from "../content/schemas";
import type { ToolDefinition } from "../content/types";
import { getPublicToolRepository, githubHeaders } from "./public-repository";

const SHA256_PATTERN = /^[a-fA-F0-9]{64}$/;
const MAX_INSTALLER_BYTES = 512 * 1024 * 1024;
const MAX_DOWNLOAD_REDIRECTS = 5;
const INSTALLER_FETCH_TIMEOUT_MS = 60_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export const githubReleaseAssetSchema = z.object({
  name: z.string(),
  browser_download_url: z.string().url(),
  url: z.string().url(),
  digest: z.string().nullable().optional(),
});
export type GitHubReleaseAsset = z.infer<typeof githubReleaseAssetSchema>;

const githubReleaseSchema = z.object({
  tag_name: z.string(),
  html_url: z.string().url(),
  assets: z.array(githubReleaseAssetSchema),
});

export type ToolRelease =
  | { available: true; manifest: ReleaseManifest; installerUrl: string; checksumUrl: string }
  | { available: false; reason: string; releaseUrl?: string };

function normalizeSha256(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return SHA256_PATTERN.test(normalized) ? normalized : null;
}

function checksumFromText(value: string): string | null {
  return normalizeSha256(value.trim().split(/\s+/)[0] ?? "");
}

function digestSha256(value: string): string | null {
  const match = /^sha256:([a-fA-F0-9]{64})$/.exec(value);
  return match ? match[1].toLowerCase() : null;
}

function isReleaseUrl(value: string, repository: string, action: "tag" | "download", tag: string, asset?: string) {
  try {
    const url = new URL(value);
    const segments = url.pathname.slice(1).split("/").map(decodeURIComponent);
    const expected = [...repository.split("/"), "releases", action, tag, ...(asset ? [asset] : [])];
    return url.origin === "https://github.com" && !url.username && !url.password && !url.search && !url.hash
      && segments.length === expected.length
      && segments.every((part, index) => index < 2 ? part.toLowerCase() === expected[index].toLowerCase() : part === expected[index]);
  } catch {
    return false;
  }
}

const releaseAssetOrigins = new Set(["https://github.com", "https://release-assets.githubusercontent.com", "https://objects.githubusercontent.com"]);

async function fetchInstallerResponse(url: string): Promise<Response> {
  let currentUrl = new URL(url);
  const signal = AbortSignal.timeout(INSTALLER_FETCH_TIMEOUT_MS);

  for (let redirectCount = 0; redirectCount <= MAX_DOWNLOAD_REDIRECTS; redirectCount += 1) {
    if (!releaseAssetOrigins.has(currentUrl.origin) || currentUrl.username || currentUrl.password) throw new Error("Invalid GitHub asset origin");

    const response = await fetch(currentUrl, {
      redirect: "manual",
      cache: "no-store",
      signal,
    });
    if (!REDIRECT_STATUSES.has(response.status)) return response;

    if (redirectCount === MAX_DOWNLOAD_REDIRECTS) {
      throw new Error(`リダイレクト回数が ${MAX_DOWNLOAD_REDIRECTS} 回を超えました。`);
    }
    const location = response.headers.get("location");
    if (!location) throw new Error("リダイレクト先がありません。");
    currentUrl = new URL(location, currentUrl);
  }

  throw new Error("MSI のダウンロード先を解決できません。");
}

/**
 * Streams the remote MSI into a SHA-256 hash while enforcing response-size limits.
 */
async function calculateInstallerSha256(url: string): Promise<string> {
  const response = await fetchInstallerResponse(url);
  if (!response.ok) throw new Error(`MSI の取得に失敗しました (HTTP ${response.status})。`);

  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      throw new Error("MSI の Content-Length が不正です。");
    }
    if (contentLength > MAX_INSTALLER_BYTES) {
      throw new Error(`MSI が最大サイズ ${MAX_INSTALLER_BYTES} bytes を超えています。`);
    }
  }
  if (!response.body) throw new Error("MSI のレスポンス本文がありません。");

  const hash = createHash("sha256");
  const reader = response.body.getReader();
  let receivedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    receivedBytes += value.byteLength;
    if (receivedBytes > MAX_INSTALLER_BYTES) {
      await reader.cancel();
      throw new Error(`MSI が最大サイズ ${MAX_INSTALLER_BYTES} bytes を超えています。`);
    }
    hash.update(value);
  }

  if (contentLengthHeader !== null && receivedBytes !== Number(contentLengthHeader)) {
    throw new Error("MSI の実サイズが Content-Length と一致しません。");
  }
  return hash.digest("hex");
}

async function readReleaseMetadata(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) throw new Error("Missing GitHub asset body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("GitHub release metadata is too large");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function getValidatedToolRelease(tool: ToolDefinition, live = false): Promise<ToolRelease> {
  try {
    return await validateToolRelease(tool, live);
  } catch {
    return { available: false, reason: "GitHub Release を取得・検証できませんでした。" };
  }
}

async function validateToolRelease(tool: ToolDefinition, live: boolean): Promise<ToolRelease> {
  if (tool.kind !== "windows-app") return { available: false, reason: "ライブラリにはインストーラー配布はありません。" };
  if (!await getPublicToolRepository(tool.repository, live)) return { available: false, reason: "公開 GitHub リポジトリを確認できません。" };
  const response = await fetch(`https://api.github.com/repos/${tool.repository}/releases/latest`, {
    headers: githubHeaders,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    ...(live ? { cache: "no-store" } : { next: { revalidate: 300 } }),
  });
  if (!response.ok) return { available: false, reason: `Release 情報を取得できませんでした (${response.status})。` };
  const releaseResult = githubReleaseSchema.safeParse(await response.json());
  if (!releaseResult.success) return { available: false, reason: "Release 情報の形式が不正です。" };
  const release = releaseResult.data;
  if (!isReleaseUrl(release.html_url, tool.repository, "tag", release.tag_name) || release.assets.some((asset) => !isReleaseUrl(asset.browser_download_url, tool.repository, "download", release.tag_name, asset.name))) {
    return { available: false, reason: "同じ GitHub リポジトリの Release 配布物を確認できません。" };
  }
  const manifestAsset = release.assets.find((asset) => asset.name === "manifest.json");
  if (!manifestAsset) return { available: false, reason: "検証用 manifest.json がありません。", releaseUrl: release.html_url };

  const manifestResponse = await fetchInstallerResponse(manifestAsset.browser_download_url);
  if (!manifestResponse.ok) return { available: false, reason: "manifest.json を取得できません。", releaseUrl: release.html_url };
  const parsed = releaseManifestSchema.safeParse(JSON.parse(await readReleaseMetadata(manifestResponse, 128 * 1024)));
  if (!parsed.success) return { available: false, reason: "manifest.json の形式が不正です。", releaseUrl: release.html_url };
  const manifest = parsed.data;
  if (manifest.tag !== release.tag_name || manifest.releaseUrl !== release.html_url) {
    return { available: false, reason: "manifest と Release の識別情報が一致しません。", releaseUrl: release.html_url };
  }
  const installer = release.assets.find((asset) => asset.name === manifest.installer);
  const checksum = release.assets.find((asset) => asset.name === `${manifest.installer}.sha256` || asset.name === "SHA256");
  if (!installer || !checksum) return { available: false, reason: "MSI または SHA-256 ファイルが同じ Release にありません。", releaseUrl: release.html_url };
  const checksumResponse = await fetchInstallerResponse(checksum.browser_download_url);
  if (!checksumResponse.ok) {
    return { available: false, reason: `SHA-256 ファイルを取得できませんでした (${checksumResponse.status})。`, releaseUrl: release.html_url };
  }
  const manifestSha256 = normalizeSha256(manifest.sha256);
  const checksumSha256 = checksumFromText(await readReleaseMetadata(checksumResponse, 4096));
  if (!manifestSha256 || !checksumSha256) {
    return { available: false, reason: "manifest または SHA-256 ファイルのハッシュ形式が不正です。", releaseUrl: release.html_url };
  }
  if (checksumSha256 !== manifestSha256) {
    return { available: false, reason: "manifest と SHA-256 ファイルが一致しません。", releaseUrl: release.html_url };
  }

  if (installer.digest != null) {
    const assetSha256 = digestSha256(installer.digest);
    if (!assetSha256) {
      return { available: false, reason: "GitHub Release asset の digest 形式が不正です。", releaseUrl: release.html_url };
    }
    if (assetSha256 !== manifestSha256) {
      return { available: false, reason: "GitHub Release asset の digest が manifest および SHA-256 ファイルと一致しません。", releaseUrl: release.html_url };
    }
  } else {
    try {
      const binarySha256 = await calculateInstallerSha256(installer.browser_download_url);
      if (binarySha256 !== manifestSha256) {
        return { available: false, reason: "MSI 本体の SHA-256 が manifest および SHA-256 ファイルと一致しません。", releaseUrl: release.html_url };
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "不明なエラー";
      return { available: false, reason: `MSI 本体を検証できませんでした: ${detail}`, releaseUrl: release.html_url };
    }
  }

  return { available: true, manifest, installerUrl: installer.browser_download_url, checksumUrl: checksum.browser_download_url };
}


export type LibraryPackage = { name: string; url: string; sha256: string };

export async function getValidatedLibraryPackages(repository: string, live = false): Promise<LibraryPackage[]> {
  try {
    if (!await getPublicToolRepository(repository, live)) return [];
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
      headers: githubHeaders, redirect: "error", signal: AbortSignal.timeout(8000),
      ...(live ? { cache: "no-store" } : { next: { revalidate: 300 } }),
    });
    if (!response.ok) return [];
    const result = githubReleaseSchema.safeParse(await response.json());
    if (!result.success) return [];
    const release = result.data;
    if (!isReleaseUrl(release.html_url, repository, "tag", release.tag_name)) return [];
    return release.assets.flatMap((asset) => {
      if (!/\.nupkg$/i.test(asset.name)) return [];
      const sha256 = asset.digest ? digestSha256(asset.digest) : null;
      return sha256 && isReleaseUrl(asset.browser_download_url, repository, "download", release.tag_name, asset.name)
        ? [{ name: asset.name, url: asset.browser_download_url, sha256 }]
        : [];
    });
  } catch {
    return [];
  }
}

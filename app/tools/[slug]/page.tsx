import Link from "next/link";
import { getPublicToolRepository } from "@/lib/tools/public-repository";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CustomHeader from "@/components/atoms/CustomHeader";
import SafeMarkdown from "@/components/organisms/SafeMarkdown";
import ContentTagLinks from "@/components/molecules/ContentTagLinks";
import { getContentSnapshot } from "@/lib/content/repository";
import { getRepositoryReadme } from "@/lib/tools/readme";
import { getValidatedLibraryPackages, getValidatedToolRelease } from "@/lib/tools/releases";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const snapshot = await getContentSnapshot();
  const tool = snapshot.tools.find((item) => item.slug === slug);
  return tool ? { title: tool.name, description: tool.summary } : {};
}

export default async function ToolDetailPage({ params }: Props) {
  const { slug } = await params;
  const snapshot = await getContentSnapshot();
  const tool = snapshot.tools.find((item) => item.slug === slug);
  if (!tool) notFound();
  if (!await getPublicToolRepository(tool.repository)) return <main className="page-container"><CustomHeader>{tool.name}</CustomHeader><p className="notice">公開 GitHub リポジトリを確認できないため、配布は利用できません。</p></main>;
  const [readme, release, packages] = await Promise.all([getRepositoryReadme(tool.repository), tool.kind === "windows-app" ? getValidatedToolRelease(tool) : { available: false as const, reason: "", releaseUrl: undefined }, tool.kind === "library" ? getValidatedLibraryPackages(tool.repository) : []]);
  return <main className="page-container"><header className="page-header"><CustomHeader>{tool.name}</CustomHeader><p className="page-lead">{tool.summary}</p><p><span className="pill">{tool.kind === "library" ? "開発者向けライブラリ" : "Windows アプリ"}</span></p></header>
    <section className="stack" aria-labelledby="distribution"><CustomHeader id="distribution" level={2}>配布</CustomHeader>
      {tool.kind === "library" ? <div className="notice"><p>この製品はライブラリです。GitHub Release の NuGet パッケージを利用できます。</p>{packages.length ? <ul>{packages.map((asset) => <li key={asset.name}><a href={asset.url}>{asset.name}</a><details><summary>SHA-256</summary><code>{asset.sha256}</code></details></li>)}</ul> : <p>同じ公開リポジトリの正式 Release に検証済みパッケージがありません。</p>}</div>
      : release.available ? <div className="notice"><p>version {release.manifest.version} / {release.manifest.architecture} / Windows {release.manifest.minimumWindowsVersion} 以降</p><p><a className="button-link" href={release.installerUrl}>検証済み MSI をダウンロード</a> <a href={release.checksumUrl}>SHA-256</a></p><p>現在の MSI は未署名です。ダウンロード後に SHA-256 を確認してください。</p></div>
      : <div className="notice notice--error"><p>{release.reason}</p>{release.releaseUrl && <a href={release.releaseUrl} target="_blank" rel="noreferrer">GitHub Release を確認</a>}</div>}
    </section>
    {readme && <section aria-label={`${tool.name} README`}><SafeMarkdown source={readme.source} repositoryContext={readme} /></section>}
    <p><Link href={"/contact?target=tool:" + encodeURIComponent(tool.slug)}>このツールについて問い合わせる</Link></p>
    <ContentTagLinks tagIds={tool.tags} tagDefinitions={snapshot.tagDefinitions} listPath="/tools" />
  </main>;
}

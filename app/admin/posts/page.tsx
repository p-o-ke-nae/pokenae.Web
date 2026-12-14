import Link from "next/link";
import CustomHeader from "@/components/atoms/CustomHeader";
import AdminContentNavigation from "@/components/molecules/AdminContentNavigation";
import ResponsiveActionGroup from "@/components/molecules/ResponsiveActionGroup";
import PublishingHeader from "@/components/molecules/PublishingHeader";
import PostList from "@/components/organisms/PostList";
import { getFreshContentSnapshotWithRevision } from "@/lib/content/repository";
import { getOpenContentPullRequests } from "@/lib/github/content-writer";

async function loadPostsPage() {
  const [snapshot, pullRequests] = await Promise.all([getFreshContentSnapshotWithRevision(), getOpenContentPullRequests()]);
  return { snapshot, pullRequests, checkedAt: Date.now() };
}

export default async function AdminPostsPage() {
  const { snapshot: { revision, content }, pullRequests, checkedAt } = await loadPostsPage();
  return <main className="page-container stack">
    <AdminContentNavigation current="/admin/posts" />
    <PublishingHeader title="記事の公開管理" lead="記事の作成、レビュー、公開状況の確認を行います。"><ResponsiveActionGroup>
      <Link className="button-link" href="/admin/posts/new">新規記事</Link>
    </ResponsiveActionGroup></PublishingHeader>
    <PostList posts={content.posts} baseRevision={revision} now={checkedAt} />
    <section className="stack"><CustomHeader level={2}>公開申請・レビュー待ち</CustomHeader>{pullRequests.length ? pullRequests.map((pr) => {
      const isPostPullRequest = /^content\/[a-z0-9]+(?:-[a-z0-9]+)*-\d{14}$/.test(pr.head.ref);
      return <article key={pr.number} className="notice"><strong>#{pr.number} {pr.title}{pr.draft ? " (下書きPR)" : ""}</strong><p><a href={pr.html_url} target="_blank" rel="noreferrer">GitHubで確認</a>{isPostPullRequest ? <> <Link href={`/admin/posts/pull-requests/${pr.number}`}>管理画面で修正</Link></> : null}</p></article>;
    }) : <p className="empty-state">レビュー待ちPRはありません。</p>}</section>
  </main>;
}

import { notFound } from "next/navigation";
import matter from "gray-matter";
import PublishingHeader from "@/components/molecules/PublishingHeader";
import AdminContentNavigation from "@/components/molecules/AdminContentNavigation";
import PostEditor from "@/components/organisms/PostEditor";
import { getContentMarkdownContext, getFreshContentAdminSnapshot } from "@/lib/content/repository";
import { postFrontmatterSchema } from "@/lib/content/schemas";

export default async function EditPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const snapshot = await getFreshContentAdminSnapshot();
  const entry = snapshot.postSources.find(({ path }) => path === `content/posts/${slug}/index.md`);
  if (!entry) notFound();
  const source = matter(entry.source);
  const frontmatter = postFrontmatterSchema.safeParse(source.data);
  if (!frontmatter.success) notFound();
  const post = { ...frontmatter.data, body: source.content.trim() };
  return <main className="page-container stack"><AdminContentNavigation current="/admin/posts" /><PublishingHeader title="記事を編集" lead="変更内容をプレビューしてから公開申請します。" stage={0} /><PostEditor initial={post} baseRevision={snapshot.revision} initialTagDefinitions={snapshot.tags} repositoryContext={getContentMarkdownContext(snapshot.revision, entry.path)} /></main>;
}

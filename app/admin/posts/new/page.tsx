import PublishingHeader from "@/components/molecules/PublishingHeader";
import AdminContentNavigation from "@/components/molecules/AdminContentNavigation";
import PostEditor from "@/components/organisms/PostEditor";
import { getContentSnapshotWithRevision } from "@/lib/content/repository";

export default async function NewPostPage() {
  const { revision, content } = await getContentSnapshotWithRevision();
  return <main className="page-container stack"><AdminContentNavigation current="/admin/posts" /><PublishingHeader title="記事を作成" lead="本文を書いて、公開前にプレビューで確認します。" stage={0} /><PostEditor baseRevision={revision} initialTagDefinitions={content.tagDefinitions} /></main>;
}

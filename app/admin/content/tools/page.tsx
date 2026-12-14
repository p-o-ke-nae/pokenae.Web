import PublishingHeader from "@/components/molecules/PublishingHeader";
import AdminContentNavigation from "@/components/molecules/AdminContentNavigation";
import ToolEditor from "@/components/organisms/ToolEditor";
import { getContentAdminSnapshot } from "@/lib/content/repository";

export default async function ToolAdminPage() {
  const snapshot = await getContentAdminSnapshot();
  return <main className="page-container stack">
    <AdminContentNavigation current="/admin/content/tools" />
    <PublishingHeader title="ツールの公開管理" lead="ツールとライブラリの登録、レビュー、公開状況の確認を行います。" />
    <ToolEditor initial={snapshot.tools} baseRevision={snapshot.revision} tagDefinitions={snapshot.tags} />
  </main>;
}

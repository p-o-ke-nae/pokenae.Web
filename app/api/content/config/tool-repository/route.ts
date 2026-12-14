import { getAdminAuthorization } from "@/lib/auth/admin";
import { getPublicToolRepository, repositoryFromUrl } from "@/lib/tools/public-repository";
import { getRepositoryReadme } from "@/lib/tools/readme";

export async function GET(request: Request) {
  const auth = await getAdminAuthorization();
  if (!auth.authorized) return Response.json({}, { status: auth.status });
  const value = new URL(request.url).searchParams.get("url");
  const repository = value && value.length <= 220 ? repositoryFromUrl(value) : null;
  if (!repository) return Response.json({ error: "GitHub の公開リポジトリ URL を入力してください。" }, { status: 400 });
  const info = await getPublicToolRepository(repository, true);
  if (!info) return Response.json({ error: "公開リポジトリを確認できません。URL、公開設定、GitHub の状態を確認してください。" }, { status: 422 });
  const readme = await getRepositoryReadme(info.full_name).catch(() => null);
  return Response.json({
    repository: info.full_name,
    name: info.full_name.split("/")[1],
    description: info.description,
    readmeUrl: readme ? `https://github.com/${info.full_name}/blob/${readme.commitSha}/${readme.path.split("/").map(encodeURIComponent).join("/")}` : null,
  });
}

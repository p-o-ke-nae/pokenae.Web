import "server-only";
import { toolSchema } from "../content/schemas";
import { getPublicToolRepository } from "./public-repository";
import { getValidatedToolRelease } from "./releases";

export async function getToolPublicationIssues(entries: unknown[]) {
  const issues: { path: (number | string)[]; message: string }[] = [];
  // Sequence checks: save creates a PR only after each proposed distribution is validated.
  for (const [index, raw] of entries.entries()) {
    const tool = toolSchema.parse(raw);
    try {
      if (tool.kind === "windows-app") {
        const release = await getValidatedToolRelease(tool, true);
        if (!release.available) issues.push({ path: ["tools", index, "repository"], message: release.reason });
      } else if (!await getPublicToolRepository(tool.repository, true)) {
        issues.push({ path: ["tools", index, "repository"], message: "公開 GitHub リポジトリを確認できません。" });
      }
    } catch {
      issues.push({ path: ["tools", index, "repository"], message: "GitHub の公開情報を確認できません。時間をおいて再試行してください。" });
    }
  }
  return issues;
}

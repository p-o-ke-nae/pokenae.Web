export type PostFormat = "heading" | "bold" | "list" | "link" | "code";

export function formatPostSelection(kind: PostFormat, selected: string) {
  switch (kind) {
    case "heading": return { prefix: "## ", text: selected || "見出し", suffix: "" };
    case "bold": return { prefix: "**", text: selected || "強調", suffix: "**" };
    case "list": return { prefix: "- ", text: selected ? selected.replaceAll("\n", "\n- ") : "項目", suffix: "" };
    case "link": return { prefix: "[", text: selected || "リンク名", suffix: "](https://example.com)" };
    case "code": return { prefix: "```\n", text: selected || "コード", suffix: "\n```" };
  }
}

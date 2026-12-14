import type { Post } from "./types";

export function publicationLabel(post: Pick<Post, "status" | "publishedAt">, now: number) {
  if (post.status === "draft") return "下書き";
  const published = Date.parse(post.publishedAt);
  if (!Number.isFinite(published)) return "要確認";
  return published > now ? "予約済み" : "公開済み";
}

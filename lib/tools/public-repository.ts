import "server-only";
import { z } from "zod";

export const githubHeaders = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
const repositoryPattern = /^[a-z\d](?:[a-z\d-]{0,38})\/[a-z\d_.-]{1,100}$/i;

export function repositoryName(value: string): string | null {
  const name = value.trim();
  if (!repositoryPattern.test(name) || [".", ".."].includes(name.split("/")[1])) return null;
  return name;
}

export function repositoryFromUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.origin !== "https://github.com" || url.username || url.password || url.search || url.hash) return null;
    return repositoryName(url.pathname.replace(/^\//, "").replace(/\/$/, ""));
  } catch { return null; }
}

const publicRepository = z.object({
  private: z.literal(false),
  visibility: z.literal("public"),
  full_name: z.string(),
  default_branch: z.string().min(1),
  description: z.string().nullable(),
});

export async function getPublicToolRepository(repository: string, live = false) {
  const name = repositoryName(repository);
  if (!name) return null;
  try {
    const response = await fetch(`https://api.github.com/repos/${name}`, {
      headers: githubHeaders,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      ...(live ? { cache: "no-store" } : { next: { revalidate: 300 } }),
    });
    if (!response.ok) return null;
    const result = publicRepository.safeParse(await response.json());
    if (!result.success || result.data.full_name.toLowerCase() !== name.toLowerCase()) return null;
    return result.data;
  } catch {
    return null;
  }
}

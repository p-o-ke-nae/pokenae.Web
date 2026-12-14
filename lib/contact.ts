import { z } from "zod";
import type { ContentSnapshot } from "@/lib/content/types";

export const contactSchema = z.object({
  target: z.string().trim().max(140),
  message: z.string().trim().min(1).max(4000),
  email: z.union([z.literal(""), z.email().max(254)]).default(""),
  submissionId: z.uuid(),
  website: z.string().max(200).default(""),
}).strict();

export type ContactCategory = "tool" | "app" | "post" | "other";
export type ContactTarget = { id: string; category: ContactCategory; name: string; label: string; path: string };
type Catalog = Pick<ContentSnapshot, "posts" | "tools" | "apps">;

export function contactTargets({ posts, tools, apps }: Catalog, now = Date.now()): ContactTarget[] {
  return [
    { id: "other", category: "other", name: "その他", label: "その他", path: "" },
    ...tools.map(({ slug, name }) => ({
      id: `tool:${slug}`, category: "tool" as const, name, label: `ツール：${name}`, path: `/tools/${slug}`,
    })),
    ...apps.filter(({ status }) => status === "published").map(({ slug, name, href }) => ({
      id: `app:${slug}`, category: "app" as const, name, label: `Webアプリ：${name}`, path: href,
    })),
    ...posts.filter(({ status, publishedAt }) => status === "published" && Date.parse(publishedAt) <= now)
      .map(({ slug, title }) => ({
        id: `post:${slug}`, category: "post" as const, name: title, label: `記事：${title}`, path: `/blog/${slug}`,
      })),
  ];
}


export function contactConfig(env: Record<string, string | undefined> = process.env) {
  if (env.CONTACT_ENABLED !== "true") return null;
  const key = env.CONTACT_REDMINE_API_KEY;
  const tracker = Number(env.CONTACT_REDMINE_TRACKER_ID);
  const numberField = Number(env.CONTACT_REDMINE_NUMBER_FIELD_ID);
  const sourceField = Number(env.CONTACT_REDMINE_SOURCE_FIELD_ID);
  const validId = (x: number) => Number.isSafeInteger(x) && x > 0;
  if (!key || ![tracker, numberField, sourceField].every(validId) || numberField === sourceField) return null;
  try {
    const redmine = new URL(env.CONTACT_REDMINE_URL ?? "");
    const origin = new URL(env.CONTACT_SITE_ORIGIN ?? "");
    if (redmine.protocol !== "https:" || redmine.username || redmine.password || origin.protocol !== "https:") return null;
    return { key, tracker, numberField, sourceField, redmine: redmine.origin, origin: origin.origin };
  } catch { return null; }
}

type Config = NonNullable<ReturnType<typeof contactConfig>>;
type Data = z.infer<typeof contactSchema>;
type Target = ReturnType<typeof contactTargets>[number];

export async function fileInquiry(config: Config, data: Data, target: Target, request = fetch) {
  const endpoint = new URL("/issues.json", config.redmine);
  const headers = { "X-Redmine-API-Key": config.key, Accept: "application/json" };
  const settings = () => ({ cache: "no-store" as const, redirect: "error" as const, signal: AbortSignal.timeout(8000) });
  const check = new URL(endpoint);
  check.searchParams.set("project_id", "pokenae-web");
  check.searchParams.set("status_id", "*");
  check.searchParams.set(`cf_${config.numberField}`, data.submissionId);
  check.searchParams.set("limit", "2");
  const lookup = await request(check, { headers, ...settings() });
  if (!lookup.ok) throw new Error("Inquiry lookup failed");
  const existing = z.object({ issues: z.array(z.object({
    id: z.number().int().positive(),
    custom_fields: z.array(z.object({ id: z.number(), value: z.unknown() })).optional(),
  })) }).parse(await lookup.json());
  if (existing.issues.some((issue) => issue.custom_fields?.some(
    (field) => field.id === config.numberField && field.value === data.submissionId,
  ))) return;
  if (existing.issues.length) throw new Error("Unexpected inquiry lookup match");
  const description = [
    `対象: ${target.label}`,
    `識別子: ${target.id}`,
    target.path && `対象URL: ${new URL(target.path, config.origin)}`,
    data.email && `返信先: ${data.email}`,
    "",
    data.message,
  ].join("\n");
  const response = await request(endpoint, {
    ...settings(), method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ issue: {
      project_id: "pokenae-web", tracker_id: config.tracker, is_private: true,
      subject: `[お問い合わせ] ${target.label}`.slice(0, 120), description,
      custom_fields: [
        { id: config.numberField, value: data.submissionId },
        { id: config.sourceField, value: "お問い合わせ" },
      ],
    } }),
  });
  if (response.status !== 201) throw new Error("Inquiry creation failed");
}

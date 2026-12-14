import { describe, expect, it, vi } from "vitest";
import { contactConfig, contactSchema, contactTargets, fileInquiry } from "./contact";
import type { AppDefinition, Post, ToolDefinition } from "./content/types";

const id = "61d1a670-0b31-4f4e-8a5b-44f0407faa71";
const data = contactSchema.parse({ target: "other", message: "テスト", submissionId: id });
const target = { id: "other", category: "other" as const, name: "その他", label: "その他", path: "" };
const config = { key: "test-only", tracker: 3, numberField: 2, sourceField: 1, redmine: "https://redmine.example.com", origin: "https://example.com" };

describe("contact", () => {
  it("lists only public content, as well as other", () => {
    const post = (slug: string, status: Post["status"], publishedAt: string) => ({ slug, title: slug, status, publishedAt, category: "blog" }) as Post;
    const posts = [post("visible", "published", "2025-01-01"), post("draft", "draft", "2025-01-01"), post("future", "published", "2030-01-01")];
    const tools = [{ slug: "tool", name: "Tool" } as ToolDefinition];
    const app = (slug: string, status: AppDefinition["status"]): AppDefinition => ({
      slug, name: slug, status, summary: "", href: "/" + slug, imageAlt: "", order: 1, tags: [],
    });
    const apps = [app("game-library", "published"), app("hidden", "draft"), app("old", "archived")];
    const targets = contactTargets({ posts, tools, apps }, Date.parse("2026-12-14"));
    expect(targets.map(({ id, category }) => [id, category])).toEqual([
      ["other", "other"], ["tool:tool", "tool"], ["app:game-library", "app"], ["post:visible", "post"],
    ]);
    expect(targets.find(({ id }) => id === "app:game-library")).toMatchObject({
      path: "/game-library", label: "Webアプリ：game-library",
    });
  });
  it("stays off if its integration is not configured", () => {
    expect(contactConfig({ CONTACT_ENABLED: "true" })).toBeNull();
  });
  it("files a private ticket and keeps the address out of the subject and tracking fields", async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ issues: [] }))
      .mockResolvedValueOnce(Response.json({ issue: { id: 1 } }, { status: 201 }));
    await fileInquiry(config, { ...data, email: "test@example.com" }, target, send);
    const body = JSON.parse(String(send.mock.calls[1][1]?.body)).issue;
    expect(body).toMatchObject({ is_private: true, project_id: "pokenae-web", subject: "[お問い合わせ] その他" });
    expect(body.description).toContain("test@example.com");
    expect(JSON.stringify(body.custom_fields)).not.toContain("test@example.com");
    expect(new URL(String(send.mock.calls[0][0])).searchParams.get("cf_2")).toBe(id);
  });
  it("does not post the same submission twice", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ issues: [{ id: 1, custom_fields: [{ id: 2, value: id }] }] }));
    await fileInquiry(config, data, target, send);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("fails closed if the Redmine custom filter was ignored", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ issues: [{ id: 1 }] }));
    await expect(fileInquiry(config, data, target, send)).rejects.toThrow("Unexpected inquiry lookup match");
    expect(send).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it } from "vitest";
import { formatPostSelection } from "./post-editor-format";
import { isRestorablePostDraft } from "./post-editor-draft";

const now = Date.parse("2026-12-14T00:00:00Z");
const minimal = { post: { title: "記事", body: "本文" }, tagDefinitions: [], skipInfo: false };

describe("post editor helpers", () => {
  it("uses valid Markdown for common formatting without rewriting the selected content", () => {
    expect(formatPostSelection("bold", "太字")).toEqual({ prefix: "**", text: "太字", suffix: "**" });
    expect(formatPostSelection("list", "一\n二").text).toBe("一\n- 二");
    expect(formatPostSelection("link", "").suffix).toBe("](https://example.com)");
  });
  it("keeps existing text drafts and current image drafts, but not corrupt or expired data", () => {
    expect(isRestorablePostDraft({ ...minimal, version: 3, savedAt: new Date(now).toISOString() }, now)).toBe(true);
    expect(isRestorablePostDraft({ ...minimal, version: 4, savedAt: new Date(now).toISOString(), images: [{ path: "./images/paste.png", file: new File(["image"], "paste.png") }] }, now)).toBe(true);
    expect(isRestorablePostDraft({ ...minimal, version: 4, savedAt: "2026-01-01", images: [] }, now)).toBe(false);
    expect(isRestorablePostDraft({ ...minimal, version: 4, savedAt: new Date(now).toISOString(), images: [{ path: "./images/paste.png" }] }, now)).toBe(false);
  });
});

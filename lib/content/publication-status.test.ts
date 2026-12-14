import { describe, expect, it } from "vitest";
import { publicationLabel } from "./publication-status";

describe("publicationLabel", () => {
  const now = Date.parse("2026-12-14T07:00:00Z");
  it("uses merged content dates to distinguish draft, scheduled and published", () => {
    expect(publicationLabel({ status: "draft", publishedAt: "2025-01-01" }, now)).toBe("下書き");
    expect(publicationLabel({ status: "published", publishedAt: "2027-01-01" }, now)).toBe("予約済み");
    expect(publicationLabel({ status: "published", publishedAt: "2026-12-14T07:00:00Z" }, now)).toBe("公開済み");
  });
});

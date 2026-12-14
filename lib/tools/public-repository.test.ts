import { afterEach, describe, expect, it, vi } from "vitest";
import { getPublicToolRepository, repositoryFromUrl } from "./public-repository";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());
const metadata = { private: false, visibility: "public", full_name: "owner/repo", default_branch: "main", description: null };

describe("public GitHub tool source", () => {
  it("accepts only a GitHub repository URL", () => {
    expect(repositoryFromUrl("https://github.com/owner/repo")).toEqual("owner/repo");
    expect(repositoryFromUrl("https://github.com/owner/repo/releases")).toBeNull();
    expect(repositoryFromUrl("https://example.com/owner/repo")).toBeNull();
  });
  it("uses no privileged token and disables caching for the publication check", async () => {
    const request = vi.fn(async () => Response.json(metadata));
    vi.stubGlobal("fetch", request);
    await expect(getPublicToolRepository("owner/repo", true)).resolves.toEqual(metadata);
    expect(request).toHaveBeenCalledWith("https://api.github.com/repos/owner/repo", {
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      cache: "no-store", redirect: "error", signal: expect.any(AbortSignal),
    });
  });
  it("rejects private, missing, and unexpected repository metadata", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ ...metadata, private: true, visibility: "private" }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ ...metadata, full_name: "owner/other" }));
    vi.stubGlobal("fetch", request);
    for (let n = 0; n < 3; n++) await expect(getPublicToolRepository("owner/repo")).resolves.toBeNull();
  });
});

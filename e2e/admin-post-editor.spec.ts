import { expect, test } from "@playwright/test";
import { encode } from "next-auth/jwt";

const editorEmail = "e2e-editor@example.invalid";
const onePixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==", "base64");

test("記事の執筆、画像つき下書き復元、公開申請の競合", async ({ context, page, baseURL }) => {
  test.setTimeout(90_000);
  if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(new URL(baseURL).origin)) throw new Error("Admin test requires the local fixture server");
  const value = await encode({ secret: "e2e-secret", token: { email: editorEmail, name: "Test editor" } });
  await context.addCookies([{ name: "next-auth.session-token", value, url: baseURL }]);
  await page.goto("/admin/posts/site-renewal");
  const body = page.getByLabel("Markdown本文");
  await expect(body).toBeEnabled();
  const original = await body.inputValue();
  expect(original.length).toBeGreaterThan(0);
  await expect(page.getByLabel("slug")).not.toBeVisible();

  await body.press("Control+End");
  await page.getByRole("button", { name: "見出し", exact: true }).press("Space");
  await expect(body).toHaveValue(/## 見出し/);
  await page.getByRole("button", { name: "画像を挿入", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "thumbnail.png", mimeType: "image/png", buffer: onePixel });
  await page.getByRole("button", { name: /を本文に挿入/ }).first().click();
  await expect(body).toHaveValue(/\.\/images\//);
  const edited = await body.inputValue();
  expect(edited.startsWith(original)).toBe(true);
  await expect(page.getByText(/下書きを保存しました/)).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "復元", exact: true }).press("Space");
  await expect(body).toHaveValue(edited);
  await expect(page.getByText(/画像を含む下書きを復元しました/)).toBeVisible();
  await page.getByRole("button", { name: "プレビュー", exact: true }).press("Space");
  await expect(body).not.toBeVisible();
  await expect(page.getByRole("region", { name: "プレビュー" }).locator("img")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "プレビュー" }).locator("img")).toHaveAttribute("src", /^blob:/);
  await page.getByRole("button", { name: "執筆", exact: true }).press("Space");

  await page.route("**/api/content/posts", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postData()).toContain("filename=");
    await route.fulfill({ status: 409, json: { code: "CONTENT_CONFLICT" } });
  });
  await page.getByRole("button", { name: "公開申請を作成" }).press("Space");
  await expect(page.getByText(/編集中の内容は残っています/)).toBeVisible();
  await expect(body).toHaveValue(edited);
});

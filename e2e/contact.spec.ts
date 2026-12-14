import { expect, test } from "@playwright/test";

test("contact controls stay readable and the submission can be retried", async ({ page }, testInfo) => {
  const sent: Record<string, string>[] = [];
  await page.route("**/api/contact", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill(sent.length === 1
      ? { status: 503, json: { error: "受付結果を確認できませんでした。" } }
      : { status: 200, json: { ok: true } });
  });
  await page.goto("/contact");
  const form = page.getByRole("form", { name: "フォームで問い合わせる" });
  const target = form.getByLabel(/お問い合わせ対象/);
  const message = form.getByLabel(/お問い合わせ内容/);
  const email = form.getByLabel(/返信先メールアドレス/);
  const submit = form.getByRole("button", { name: "問い合わせを送信" });
  await expect(form).toBeVisible();
  await expect(submit).toHaveCSS("background-color", "rgb(121, 85, 118)");
  for (const control of [target, message, email]) {
    await expect(control).toHaveCSS("border-top-color", "rgb(96, 89, 102)");
    await expect(control).toHaveCSS("font-size", "16px");
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
    .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
    .slice(0, 10).map((el) => [el.tagName, el.getAttribute("class"), Math.round(el.getBoundingClientRect().right)]));
  expect(overflow).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(target).toHaveValue("");
  await expect(form.locator("select option", { hasText: "その他" })).toBeAttached();
  await form.screenshot({ path: testInfo.outputPath("contact-form.png") });
  await submit.click();
  expect(await target.evaluate((el: HTMLSelectElement) => el.validity.valueMissing)).toBe(true);
  expect(sent).toHaveLength(0);

  await form.locator("summary").click();
  const search = form.getByRole("searchbox", { name: "ツール・記事名" });
  await search.fill("リニューアル");
  await expect(form.getByText(/候補 1 件/)).toBeVisible();
  await target.selectOption("post:site-renewal");
  await form.locator("summary").click();
  await message.fill("表示について確認です。");
  await expect(email).toHaveValue("");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("受付結果を確認できませんでした。");
  await expect(message).toHaveValue("表示について確認です。");
  await submit.click();
  await expect(form.getByRole("status")).toHaveText("お問い合わせを受け付けました。");
  await expect(message).toHaveValue("");
  await expect(target).toHaveValue("");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]).toMatchObject({ target: "post:site-renewal", email: "", message: "表示について確認です。" });
});

test("tool links preselect the published tool; other remains available", async ({ page }) => {
  await page.goto("/contact?target=tool%3Ablink-observer-tool");
  const target = page.getByLabel(/お問い合わせ対象/);
  await expect(target).toHaveValue("tool:blink-observer-tool");
  await target.selectOption("other");
  await expect(target).toHaveValue("other");
});

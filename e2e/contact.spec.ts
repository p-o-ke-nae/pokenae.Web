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
  const category = form.getByLabel(/お問い合わせの種類/);
  const target = form.getByLabel(/対象の記事/);
  const message = form.getByLabel(/お問い合わせ内容/);
  const email = form.getByLabel(/返信先メールアドレス/);
  const submit = form.getByRole("button", { name: "問い合わせを送信" });
  await expect(form).toBeVisible();
  await expect(submit).toHaveCSS("background-color", "rgb(121, 85, 118)");
  for (const control of [category, message, email]) {
    await expect(control).toHaveCSS("border-top-color", "rgb(96, 89, 102)");
    await expect(control).toHaveCSS("font-size", "16px");
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
    .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
    .slice(0, 10).map((el) => [el.tagName, el.getAttribute("class"), Math.round(el.getBoundingClientRect().right)]));
  expect(overflow).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(category).toHaveValue("");
  await expect(target).toHaveCount(0);
  await expect(category.locator("option")).toHaveText([
    "種類を選択してください", "ツール", "Webアプリ", "記事", "その他",
  ]);
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: "instant" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: testInfo.outputPath("contact-start.png"), scale: "css" });
  await submit.click();
  expect(await category.evaluate((el: HTMLSelectElement) => el.validity.valueMissing)).toBe(true);

  await category.selectOption("app");
  const app = form.getByLabel(/対象のWebアプリ/);
  await expect(app.locator("option")).toHaveText(["Webアプリを選択してください", "ゲームライブラリ"]);
  await app.selectOption("app:game-library");

  await category.selectOption("post");
  await expect(target).toHaveValue("");
  await expect(target.locator("option")).toHaveText([
    "記事を選択してください", "pokenae.com リニューアルのお知らせ", "第4世代 全国図鑑コレクション",
  ]);
  await expect(target).toHaveCSS("border-top-color", "rgb(96, 89, 102)");
  expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await target.evaluate((el: HTMLSelectElement) => el.validity.valueMissing)).toBe(true);
  expect(sent).toHaveLength(0);
  const searchToggle = form.getByRole("button", { name: "名前で絞り込む" });
  await searchToggle.scrollIntoViewIfNeeded();
  await searchToggle.click();
  await expect(form.getByRole("button", { name: "絞り込みを閉じる" })).toHaveAttribute("aria-expanded", "true");
  const search = form.getByRole("searchbox", { name: "記事の名前" });
  await search.fill("リニューアル");
  await expect(form.getByText(/候補 1 件/)).toBeVisible();
  await expect(target.locator("option")).toHaveText(["記事を選択してください", "pokenae.com リニューアルのお知らせ"]);
  await target.selectOption("post:site-renewal");
  await form.getByRole("button", { name: "絞り込みを閉じる" }).click();
  await expect(target.locator("option")).toHaveCount(3);
  await expect(target).toHaveValue("post:site-renewal");
  await message.fill("表示について確認です。");
  await expect(email).toHaveValue("");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("受付結果を確認できませんでした。");
  await expect(message).toHaveValue("表示について確認です。");
  await submit.click();
  await expect(form.getByRole("status")).toHaveText("お問い合わせを受け付けました。");
  await expect(message).toHaveValue("");
  await expect(category).toHaveValue("");
  await expect(target).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]).toMatchObject({ target: "post:site-renewal", email: "", message: "表示について確認です。" });
});

test("deep links preselect both the category and target; other does not require a target", async ({ page }) => {
  await page.goto("/contact?target=tool%3Ablink-observer-tool");
  const category = page.getByLabel(/お問い合わせの種類/);
  await expect(category).toHaveValue("tool");
  await expect(page.getByLabel(/対象のツール/)).toHaveValue("tool:blink-observer-tool");

  await page.goto("/contact?target=app%3Agame-library");
  await expect(category).toHaveValue("app");
  await expect(page.getByLabel(/対象のWebアプリ/)).toHaveValue("app:game-library");
  await category.selectOption("other");
  await expect(page.getByLabel(/対象のWebアプリ/)).toHaveCount(0);
  let submittedTarget: string | undefined;
  await page.route("**/api/contact", async (route) => {
    submittedTarget = route.request().postDataJSON().target;
    await route.fulfill({ json: { ok: true } });
  });
  await page.getByLabel(/お問い合わせ内容/).fill("その他の問い合わせです。");
  await page.getByRole("button", { name: "問い合わせを送信" }).click();
  await expect(page.getByRole("status").filter({ hasText: "お問い合わせを受け付けました。" })).toBeVisible();
  expect(submittedTarget).toBe("other");
});

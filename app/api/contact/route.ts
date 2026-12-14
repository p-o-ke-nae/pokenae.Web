import { contactConfig, contactSchema, contactTargets, fileInquiry } from "@/lib/contact";
import { getContentSnapshot } from "@/lib/content/repository";

const active = new Map<string, Promise<void>>();
const recent: number[] = [];
const WINDOW_MS = 60_000;
const MAX_BYTES = 24_000;
const json = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status });

async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode()) as unknown;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw new Error("Body too large");
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function POST(request: Request) {
  const config = contactConfig();
  if (!config) return json(503, "現在フォームを利用できません。ほかの窓口をご利用ください。");
  const origin = request.headers.get("origin");
  const isProductionAlias = config.origin === "https://pokenae.com" && origin === "https://www.pokenae.com";
  if (origin !== config.origin && !isProductionAlias) return json(403, "送信元を確認できませんでした。");
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return json(415, "送信形式が正しくありません。");
  let input;
  try {
    input = contactSchema.safeParse(await readJson(request));
  } catch {
    return json(400, "送信内容を確認してください。");
  }
  if (!input.success || input.data.website) return json(400, "入力内容を確認してください。");
  const now = Date.now();
  while (recent.length && now - recent[0] >= WINDOW_MS) recent.shift();
  if (recent.length >= 15) return json(429, "少し時間をおいてから再試行してください。");
  recent.push(now);
  try {
    const target = contactTargets(await getContentSnapshot(), now).find(({ id }) => id === input.data.target);
    if (!target) return json(400, "公開中のお問い合わせ対象を選び直してください。");
    const key = input.data.submissionId;
    let task = active.get(key);
    if (!task) {
      task = fileInquiry(config, input.data, target).finally(() => active.delete(key));
      active.set(key, task);
    }
    await task;
    return json(200);
  } catch {
    return json(503, "受付結果を確認できませんでした。内容はそのままで再試行してください。");
  }
}

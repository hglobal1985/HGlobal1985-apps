/** 出錯的紀錄：同一天、同一種錯誤合成一筆，管理中心「網站健康」看得到。不可以放電話、信箱、鑰匙。 */
import { twDay } from "../shared.ts";
import type { Base } from "./base.ts";
import { sha256 } from "./http.ts";

const clean = (s: string): string => s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "（信箱）").replace(/\b09\d{8}\b/g, "（電話）").replace(/([?&](?:token|code|key|secret|sig)=)[^&\s]+/gi, "$1…");
export type ErrorRow = { src: string; message: string; sample?: Record<string, unknown> };

export async function saveError(b: Pick<Base, "db" | "now">, e: ErrorRow): Promise<void> {
  const message = clean(e.message).slice(0, 500);
  // 編號、數字不同的同一種錯誤算同一筆。
  const sig = (await sha256(`${e.src}|${message.replace(/[0-9a-f]{8,}|\d+/gi, "#")}`)).slice(0, 24);
  await b.db
    .prepare("INSERT INTO errors (day, sig, src, message, sample_json, n, first_at, last_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT(day, sig) DO UPDATE SET n = n + 1, last_at = excluded.last_at, message = excluded.message, sample_json = excluded.sample_json")
    .bind(twDay(), sig, e.src.slice(0, 80), message, clean(JSON.stringify(e.sample ?? {})).slice(0, 2000), b.now, b.now)
    .run();
}
/** 記錄錯誤：自己絕對不會再丟出錯誤。 */
export async function logError(b: Pick<Base, "db" | "now">, src: string, e: unknown, sample?: Record<string, unknown>): Promise<void> {
  const err = e instanceof Error ? e : new Error(String(e));
  console.error(`${src}：`, clean(err.stack ?? err.message));
  await saveError(b, { src, message: err.message, sample: { ...sample, stack: (err.stack ?? "").split("\n").slice(1, 5).map((x) => x.trim()).join(" ") } }).catch(() => undefined);
}

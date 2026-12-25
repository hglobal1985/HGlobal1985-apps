/** 驗證和整理會員填的值。每一種錯誤只有一句話，前台、後台、舊接法 /v1 都一樣。 */
import { twDay } from "../../../../packages/shared/src/time.ts";
import { fail } from "../lib/errors.ts";
import { findCountry } from "./countries.ts";
import type { Field } from "./fields.ts";

export type Value = string | string[] | null;
export type Checked = { ok: true; value: Value } | { ok: false; reason: string; message: string };
const no = (reason: string, message: string): Checked => ({ ok: false, reason, message });

/** 看不見的控制字元一律不收（自我介紹可以換行）。 */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/;
const EMAIL = /^[^\s@"<>()[\]\\,;:]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const PHONE = /^\+?[0-9](?:[0-9 ()-]{4,18}[0-9])$/;
const chars = (s: string): number => [...s].length;

/** 日期是真的、1900 年以後、不是未來（台灣的今天）。 */
export function isDay(s: string, now: Date): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && Number(m[1]) >= 1900 && s <= twDay(now.getTime());
}
/** 加入日期可以只知道年份。 */
export const isJoin = (s: string, now: Date): boolean => (/^\d{4}$/.test(s) ? Number(s) >= 1950 && s <= twDay(now.getTime()).slice(0, 4) : isDay(s, now));

/** 一句話：去頭尾空白、統一寫法、不收看不見的字。 */
export function cleanText(raw: unknown, max: number, lines = false): Checked {
  if (typeof raw !== "string") return no("type", "格式不正確");
  let v = raw.normalize("NFC").trim();
  if (lines) v = v.replace(/\r\n?/g, "\n");
  if (CONTROL.test(v) || (!lines && /[\n\r\t]/.test(v))) return no("invalid_characters", "含有不允許的字元");
  return chars(v) > max ? no("too_long", `最多 ${max} 字`) : { ok: true, value: v || null };
}
export function cleanTags(raw: unknown, items: number, max: number): Checked {
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string")) return no("type", "格式不正確");
  const list = [...new Set((raw as string[]).map((x) => x.normalize("NFC").trim()).filter(Boolean))];
  if (list.length > items) return no("too_many", `最多 ${items} 項`);
  for (const x of list) {
    if (CONTROL.test(x) || /[\n\t]/.test(x)) return no("invalid_characters", "含有不允許的字元");
    if (chars(x) > max) return no("too_long", `每項最多 ${max} 字`);
  }
  return { ok: true, value: list.length ? list : null };
}
/** 網址：只收 https，不收帶帳號密碼的。 */
export function cleanUrl(raw: unknown, max = 500): Checked {
  const t = cleanText(raw, max);
  if (!t.ok || t.value === null) return t;
  try {
    const u = new URL(t.value as string);
    if (u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".")) return { ok: true, value: u.toString() };
  } catch {
    // 不是網址
  }
  return no("format", "請輸入 https:// 開頭的網址");
}

/** 一欄的值對不對；空的＝清掉。系統、中心、獎銜、上手有自己的規則，不在這裡。 */
export function checkField(f: Field, raw: unknown, now: Date): Checked {
  if (raw === null || raw === undefined || raw === "" || (Array.isArray(raw) && !raw.length)) return f.key === "legal_name" ? no("required", "請填名字") : { ok: true, value: null };
  if (f.type === "tags") return cleanTags(raw, f.items ?? 20, f.max ?? 50);
  if (f.type === "url") return cleanUrl(raw);
  const t = cleanText(raw, f.max ?? 200, f.type === "textarea");
  if (!t.ok) return t;
  const v = t.value as string | null;
  if (v === null) return f.key === "legal_name" ? no("required", "請填名字") : t;
  if (f.type === "email" && !EMAIL.test(v)) return no("format", "信箱格式不正確");
  if (f.type === "phone" && !PHONE.test(v)) return no("format", "手機格式不正確");
  if (f.type === "date" && f.key === "join_date") return isJoin(v, now) ? t : no("format", "加入年份不正確，也不能是未來");
  if (f.type === "date" && !isDay(v, now)) return no("format", "日期格式不正確");
  if (f.type === "country") {
    const code = findCountry(v);
    return code ? { ok: true, value: code } : no("not_an_option", "找不到這個國家／地區，請從建議中選擇");
  }
  if (f.options && !f.options.some((o) => o.value === v)) return no("not_an_option", "請從選項中選擇");
  return t;
}
/** 不對就直接擋下，並寫明是哪一欄。 */
export function must(label: string, key: string, r: Checked): Value {
  return r.ok ? r.value : fail(422, "invalid_field", `${label}：${r.message}`, { field: key, reason: r.reason });
}

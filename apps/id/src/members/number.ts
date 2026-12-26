/**
 * 會員編號和公開代碼（個人頁網址，例 TW1234567）。
 * 代碼＝國碼＋安麗會員編號。沒有填編號的人，系統配一組「0 開頭」的，和安麗的編號不會撞在一起。
 */
import type { NumberEntry } from "../../../../packages/shared/src/id-api.ts";
import type { Ctx } from "../env.ts";
import { type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { CALLING_CODES } from "./countries.ts";
export type { NumberEntry };

/** 系統配的：0 再加 6～9 個數字。安麗的編號不會用 0 開頭。 */
const SYSTEM = /^0\d{6,9}$/;

/** 國碼＋編號；編號本身已經用國碼開頭的（少數國家這樣寫）就不再加一次。 */
export const publicCode = (e: NumberEntry): string => (e.number.toUpperCase().startsWith(e.country) ? e.number.toUpperCase() : `${e.country}${e.number}`.toUpperCase());
export const isSystemNumber = (e: NumberEntry): boolean => SYSTEM.test(e.number.toUpperCase().startsWith(e.country) ? e.number.slice(e.country.length) : e.number);
export const isSystemCode = (code: string): boolean => /^[A-Z]{2}/.test(code) && SYSTEM.test(code.slice(2));

const digits = (n: number): string => [...crypto.getRandomValues(new Uint32Array(n))].map((x) => String(x % 10)).join("");
/** 候選的系統編號：先 7 個數字，都被用掉了才加長。 */
const candidates = (country: string): string[] => [6, 6, 6, 6, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 9, 9].map((n) => `${country}0${digits(n)}`);

/**
 * 給一個人系統編號。一次帶好幾個候選，由資料庫選第一個沒人用的：
 * 就算這一句晚一點才做（跨資料庫的待辦），也不會因為號碼剛好被用掉而卡住。
 */
export const autoCodeWork = (c: Ctx, member: string, country: string): Stmt =>
  st(
    `INSERT INTO person_codes (code, member_id, kind, now, created_at)
     SELECT x.value, ?, 'auto', 1, ? FROM json_each(?) x WHERE NOT EXISTS (SELECT 1 FROM person_codes p WHERE p.code = x.value) AND NOT EXISTS (SELECT 1 FROM person_codes p WHERE p.member_id = ? AND p.now = 1) ORDER BY x.key LIMIT 1`,
    member, c.at, JSON.stringify(candidates(country)), member,
  );

/** 整理會員填的編號（只寫數字就當台灣的）：只收數字、不可 0 開頭、3～20 碼（太短的做不出打得開的個人頁網址）；重複的只留一組，最多 50 組。 */
export function cleanNumbers(raw: unknown): NumberEntry[] {
  const no = (message: string, reason = "format"): never => fail(422, "invalid_field", message, { field: "member_number", reason });
  if (!Array.isArray(raw)) return no("會員編號的格式不正確", "type");
  const out = new Map<string, NumberEntry>();
  for (const one of raw as (string | { country?: unknown; number?: unknown })[]) {
    const x = typeof one === "string" ? { number: one } : one;
    const country = String((x as { country?: unknown })?.country ?? "TW").toUpperCase();
    const number = String(x?.number ?? "").normalize("NFKC").replace(/\s+/g, "");
    if (!CALLING_CODES[country]) return no("請選會員編號的國家");
    if (!/^\d{1,20}$/.test(number)) return no("會員編號只能輸入數字");
    if (number.startsWith("0")) return no("會員編號不可以 0 開頭");
    if (number.length < 3) return no("會員編號至少有三個數字，請看一下是不是少打了");
    const e = { country, number };
    out.set(publicCode(e), e);
  }
  if (out.size > 50) return no("會員編號最多 50 組", "too_many");
  return [...out.values()];
}
export const sameNumbers = (a: NumberEntry[], b: NumberEntry[]): boolean => a.length === b.length && a.every((x, i) => publicCode(x) === publicCode(b[i]!));

/**
 * 分享網址最後那一段：/TW1234567/2026-k7m。
 * 年份是存進來那一年（台灣），後面三個字起跳，只用不會看錯的 17 個字；一位會員裡不重複、永遠不變。
 * 以前發出去過的（流水號、比較長的）都記在 locker_codes，一樣打得開。
 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, row, rows, run, st } from "../../kernel/db.ts";
import { twDay } from "../../shared.ts";

const LETTERS = "23456789fhkmrtwxy";
const FIRST = 3;
export const isCode = (v: string): boolean => new RegExp(`^\\d{4}-[${LETTERS}]{${FIRST},8}$`).test(v) || /^\d{4}[a-z]{1,3}\d{3}$/.test(v);

function draw(year: string, len: number): string {
  let s = "";
  while (s.length < len) for (const n of crypto.getRandomValues(new Uint8Array(len * 2))) if (n < 255 - (256 % LETTERS.length) && s.length < len) s += LETTERS[n % LETTERS.length];
  return `${year}-${s}`;
}
/** 這一年用掉那個長度的一半，就多一個字：太滿了會一直抽到重複的。 */
export function lengthFor(used: number): number {
  let len = FIRST;
  while (used >= LETTERS.length ** len / 2) len++;
  return len;
}
/** 幫這位會員配 n 個還沒用過的編號。 */
export async function newCodes(b: Base, owner: string, n: number, ms = b.ms): Promise<string[]> {
  const year = twDay(ms).slice(0, 4);
  const used = (await row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM locker_codes WHERE owner_id = ? AND code >= ? AND code < ?", owner, `${year}-`, `${year}.`))?.n ?? 0;
  const got = new Set<string>();
  for (let round = 0; got.size < n && round < 8; round++) {
    const len = lengthFor(used + got.size) + (round > 3 ? 1 : 0);
    const want = new Set<string>();
    while (want.size < (n - got.size) * 2) want.add(draw(year, len));
    const taken = new Set((await rows<{ code: string }>(b.db, "SELECT code FROM locker_codes WHERE owner_id = ? AND code IN (SELECT value FROM json_each(?))", owner, JSON.stringify([...want]))).map((r) => r.code));
    for (const x of want) if (got.size < n && !taken.has(x)) got.add(x);
  }
  if (got.size < n) throw new Error("配不到分享編號");
  return [...got];
}
export const codeStmt = (b: Base, owner: string, code: string, file: string): Stmt => st(b.db, "INSERT INTO locker_codes (owner_id, code, file_id) VALUES (?, ?, ?)", owner, code, file);

const waiting = (message: string): string => `L${message}`;
/** LINE 傳來的大檔還沒存好，要先回網址：先占一個編號，存好以後檔案就用它。同一則再問一次拿到同一個。 */
export async function holdCode(b: Base, owner: string, message: string): Promise<string> {
  const had = await heldCode(b, owner, message);
  if (had) return had;
  const [code] = await newCodes(b, owner, 1);
  await codeStmt(b, owner, code!, waiting(message)).run();
  return code!;
}
export const heldCode = async (b: Base, owner: string, message: string): Promise<string | null> => (await row<{ code: string }>(b.db, "SELECT code FROM locker_codes WHERE file_id = ? AND owner_id = ?", waiting(message), owner))?.code ?? null;
/** 占好的編號改成指到這個檔案。 */
export const giveCode = (b: Base, owner: string, message: string, file: string): Stmt => st(b.db, "UPDATE locker_codes SET file_id = ? WHERE owner_id = ? AND file_id = ?", file, owner, waiting(message));

/** 網址上的編號 → 哪一個檔案；還在存的大檔給 LINE 訊息編號。 */
export async function fileByCode(b: Base, owner: string, raw: string): Promise<{ file: string } | { message: string } | null> {
  const code = raw.trim().toLowerCase();
  if (!isCode(code)) return null;
  const r = await row<{ file_id: string }>(b.db, "SELECT file_id FROM locker_codes WHERE owner_id = ? AND code = ?", owner, code);
  if (!r) return null;
  return /^L\d+$/.test(r.file_id) ? { message: r.file_id.slice(1) } : { file: r.file_id };
}
/** 合併帳號以後：兩邊剛好有一樣編號的，搬過來那一個換一個新的。 */
export async function fixCodes(b: Base, owner: string): Promise<void> {
  const lost = await rows<{ id: string }>(b.db, "SELECT f.id FROM locker_files f WHERE f.owner_id = ? AND NOT EXISTS (SELECT 1 FROM locker_codes c WHERE c.owner_id = f.owner_id AND c.code = f.code AND c.file_id = f.id) LIMIT 2000", owner);
  if (!lost.length) return;
  const codes = await newCodes(b, owner, lost.length);
  for (const [i, x] of lost.entries()) {
    await codeStmt(b, owner, codes[i]!, x.id).run();
    await run(b.db, "UPDATE locker_files SET code = ? WHERE id = ?", codes[i]!, x.id);
  }
}

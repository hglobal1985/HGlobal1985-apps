/**
 * 「影片裡講過這句話」：全文搜尋的索引（speech_find）和查詢。
 * 中文每兩個字一組、英文整個字；索引只記哪一分鐘有哪些字，找到以後再打開那一分鐘確認是哪一句。
 * 存的是還沒套詞庫的原文，所以查的時候把正確寫法換回常聽錯的寫法一起找：詞庫改了，索引不用重做。
 */
import type { SpeechLine, SpeechWord } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, st, write } from "../../kernel/db.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import type { Cut } from "./cut.ts";
import { fixerFor, myWords, siteWords } from "./glossary.ts";
import { PART, lessonsBySrc } from "./src.ts";
import type { Fixer } from "./words.ts";

/** 標點、空白拿掉（英文單字之間留一格），全部小寫：索引、查詢、找位置用同一套。 */
export function plain(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, (m, at: number, all: string) => (/[a-z0-9]/.test(all[at - 1] ?? "") && /[a-z0-9]/.test(all[at + m.length] ?? "") ? " " : ""));
}
/** 索引用的字。 */
export function gramsOf(text: string): string[] {
  const out = new Set<string>();
  for (const part of plain(text).match(/[a-z0-9]+|[^a-z0-9\s]+/g) ?? []) {
    const ch = [...part];
    if (/[a-z0-9]/.test(ch[0]!) || ch.length === 1) out.add(part);
    else for (let i = 0; i + 1 < ch.length; i++) out.add(ch[i]! + ch[i + 1]!);
  }
  return [...out];
}
/** 要找的字 → 搜尋語法：正確寫法和它常聽錯的寫法任何一種都算。太短（一個中文字）回空白＝不找。 */
export function matchOf(q: string, words: readonly Pick<SpeechWord, "term" | "wrongs">[]): string {
  const say = plain(q);
  const all = new Set([say]);
  for (const w of words) {
    const term = plain(w.term);
    if (term && say.includes(term)) for (const x of w.wrongs) if (all.size < 12) all.add(say.replace(term, plain(x)));
  }
  return [...all]
    .map((x) => gramsOf(x))
    .filter((g) => g.length && (g.length > 1 || [...g[0]!].length > 1))
    .map((g) => `(${g.map((x) => `"${x.replace(/"/g, "")}"`).join(" AND ")})`)
    .join(" OR ");
}

/** 這一分鐘裡，要找的字是從哪一句開始講的；前後文一起給。找不到是 null（字剛好都有，但不是連在一起）。 */
export function spotIn(lines: readonly Cut[], q: string): { at: number; text: string } | null {
  let all = "";
  const starts: number[] = [];
  for (const [, , t] of lines) {
    starts.push(all.length);
    all += plain(t);
  }
  const hit = all.indexOf(plain(q));
  if (hit < 0) return null;
  let i = starts.length - 1;
  while (i > 0 && starts[i]! > hit) i--;
  let text = "";
  for (let k = i; k < lines.length && text.length < 60; k++) text += lines[k]![2];
  return { at: lines[i]![0], text };
}
export type Spot = { src: string; part: number; sec: number; text: string };
type Found = { src: string; part: number; j: string };
/** 打開那一分鐘，確認真的講過、是從哪一句開始；字剛好都有但不是連在一起的不算。 */
function spot(r: Found, q: string, fix: Fixer): Spot[] {
  const at = spotIn(parse<Cut[]>(r.j, []).map(([a, z, t]): Cut => [a, z, fix(t)]), q);
  return at ? [{ src: r.src, part: r.part, sec: Math.floor(r.part * PART + at.at), text: at.text }] : [];
}
/** 哪些影片的哪一秒講過；最像的在前面。 */
export async function spotsOf(b: Base, q: string, max: number): Promise<Spot[]> {
  const match = matchOf(q, await siteWords(b));
  if (!match) return [];
  const [fix, list] = await Promise.all([
    fixerFor(b),
    rows<Found>(b.db, "SELECT p.src, p.part, p.lines_json AS j FROM (SELECT rowid AS id FROM speech_find WHERE speech_find MATCH ?1 ORDER BY rank LIMIT ?2) s JOIN transcript_parts p ON p.find_id = s.id", match, max),
  ]);
  return list.flatMap((r) => spot(r, q, fix));
}
/** 哪些雲端檔案裡講過：檔案編號 → 最前面的那一句。關掉不給人看的，只有主人自己找得到。 */
export async function saidFiles(b: Base, q: string, me: string): Promise<Map<string, Spot>> {
  const match = matchOf(q, [...(await siteWords(b)), ...(me ? await myWords(b, me) : [])]);
  if (!match) return new Map();
  const [fix, list] = await Promise.all([
    fixerFor(b, me),
    rows<Found & { file: string }>(
      b.db,
      `SELECT f.file_id AS file, p.src, p.part, p.lines_json AS j FROM (SELECT rowid AS id FROM speech_find WHERE speech_find MATCH ?1 ORDER BY rowid DESC LIMIT 3000) s
       JOIN transcript_parts p ON p.find_id = s.id JOIN transcript_files f ON f.src = p.src AND (f.shown = 1 OR f.owner_id = ?2) ORDER BY p.part LIMIT 600`,
      match, me,
    ),
  ]);
  const out = new Map<string, Spot>();
  for (const r of list) if (!out.has(r.file)) for (const x of spot(r, q, fix)) out.set(r.file, x);
  return out;
}
/** 搜尋的「影片裡講過」：換成這個人打得開的教材，一筆教材最多三句。 */
export async function saidLines(c: Ctx, q: string, n: number): Promise<{ lesson: string; sec: number; text: string }[]> {
  const [spots, cat, g] = await Promise.all([spotsOf(c, q, n * 8), c.catalog(), c.gate()]);
  const by = lessonsBySrc(cat);
  const per = new Map<string, number>();
  const out: { lesson: string; sec: number; text: string }[] = [];
  for (const x of spots) {
    const l = by.get(x.src)?.find((y) => x.sec >= Math.floor(y.start ?? 0) && (y.end === null || x.sec < y.end) && g.course(y.course).see && g.lesson(y).open);
    if (!l || (per.get(l.id) ?? 0) >= 3) continue;
    per.set(l.id, (per.get(l.id) ?? 0) + 1);
    out.push({ lesson: l.id, sec: x.sec, text: x.text });
    if (out.length >= n) break;
  }
  return out;
}
/** 這一段逐字稿裡找一句話（影片頁、課程頁的搜尋框，字已經在手上）。 */
export const linesWith = (lines: readonly SpeechLine[], q: string): SpeechLine[] => (plain(q) ? lines.filter((x) => plain(x[2]).includes(plain(q))) : []);

// ---------- 索引 ----------
const MANY = 200;
/** 把還沒放進去的放進索引（工作 speech.find）。 */
export async function fillFind(j: Job): Promise<JobOut> {
  let n = 0;
  for (;;) {
    const list = await rows<{ src: string; part: number; j: string }>(j.db, "SELECT src, part, lines_json AS j FROM transcript_parts WHERE find_id = 0 LIMIT ?", MANY);
    if (!list.length) return { note: `放進 ${n} 分鐘` };
    let id = (await row<{ id: number | null }>(j.db, "SELECT MAX(id) AS id FROM speech_find_docsize"))?.id ?? 0;
    const todo: Stmt[] = [];
    for (const r of list) {
      const words = gramsOf(parse<Cut[]>(r.j, []).map((x) => x[2]).join("")).join(" ");
      // 沒有字的那一分鐘記 -1：以後不用再看它。讀出來以後又被改過的不記，下一輪再放。
      if (words) todo.push(st(j.db, "INSERT INTO speech_find (rowid, words) VALUES (?, ?)", ++id, words));
      todo.push(st(j.db, "UPDATE transcript_parts SET find_id = ? WHERE src = ? AND part = ? AND find_id = 0 AND lines_json = ?", words ? id : -1, r.src, r.part, r.j));
    }
    await write(j.db, todo);
    n += list.length;
    if (j.left() < 30_000) return { again: 1, note: `放進 ${n} 分鐘，接著做` };
  }
}
/** 每週檢查：索引不見了（從備份還原以後）、或留了太多改掉的舊字，就整份重新整理。 */
export async function tidyFind(j: Job): Promise<{ note: string }> {
  const r = (await row<{ top: number | null; live: number }>(j.db, "SELECT MAX(find_id) AS top, COUNT(*) AS live FROM transcript_parts WHERE find_id > 0"))!;
  const f = (await row<{ top: number | null; n: number }>(j.db, "SELECT MAX(id) AS top, COUNT(*) AS n FROM speech_find_docsize"))!;
  if ((r.top ?? 0) <= (f.top ?? 0) && f.n <= r.live * 1.5 + 1000) return { note: "索引是好的" };
  await write(j.db, [st(j.db, "INSERT INTO speech_find (speech_find) VALUES ('delete-all')"), st(j.db, "UPDATE transcript_parts SET find_id = 0 WHERE find_id <> 0")]);
  return { note: "整份重新整理" };
}

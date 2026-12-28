/**
 * 問答庫（杜杜龍 2026-12-28）：第一個人問的時候 AI 回答一次、存起來，之後一樣的問題直接用這一份，不再花額度。
 * 講師多了或少了課程，才重新回答；後台「固定」的不會自動換。接著聊下去的問題要看前面聊什麼，不存。
 */
import { type AskHow, type AskRules, type BankFilter, GIFT_AT, sameAsk } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, st, write } from "../../kernel/db.ts";
import { newId, sha256 } from "../../kernel/http.ts";
import { giveGift } from "../ai/uses.ts";
import type { Lesson } from "../catalog/index.ts";
import { srcOf } from "../speech/src.ts";
import type { Row } from "./board.ts";
import { keyOf } from "./starts.ts";
import { type Target, papers } from "./target.ts";

export type BankRow = {
  id: string; kind: string; target_id: string; scope: string; word: string; question: string; answer: string; cites_json: string; uses_json: string; more: string; said: string; pinned: number; none: number;
  add_text: string; add_by: string | null; first_id: string | null; edit_id: string | null; hits: number; used: number; good: number; bad: number; at: string; updated_at: string;
};
/** 存在哪一格：問誰（哪一堂）、哪一種權限、讀了哪幾筆。 */
export type Slot = { kind: string; target: string; scope: string; said: string };
/** 接著聊的時候打的字太短（「為什麼？」）看不出在問什麼，不拿存好的答案。 */
const ALONE = 6;

export const wordOf = (question: string): string => sameAsk(question).toLowerCase();
export const reuses = (r: AskRules, kind: string): boolean => r.reuse && (kind === "person" || r.reuseCourse);
const short = async (x: string): Promise<string> => (await sha256(x)).slice(0, 24);
const playsOf = (list: readonly Lesson[]): string => list.map((l) => l.play).sort().join();

/** 讀了哪幾筆的記號。後台打開「改錯字後重新回答」時，字最後什麼時候改的也算。 */
export async function saidOf(b: Base, list: readonly Lesson[], typo: boolean): Promise<string> {
  const srcs = [...new Set(list.map(srcOf).filter(Boolean))];
  const last = typo && srcs.length ? await row<{ at: string | null }>(b.db, "SELECT MAX(edited_at) AS at FROM transcript_parts WHERE src IN (SELECT value FROM json_each(?))", JSON.stringify(srcs)) : null;
  return short(`${playsOf(list)}|${last?.at ?? ""}`);
}
export async function slotOf(b: Base, t: Target, r: AskRules): Promise<Slot> {
  // 同一段影片在別門課附了不一樣的講義，讀到的不一樣，分開存；只讀得到一部分的人也分開存，才不會看到他不能看的內容。
  const extra = t.kind === "lesson" ? t.all.flatMap(papers).map((f) => f.key).sort().join() : "";
  const mine = playsOf(t.lessons);
  const part = mine === playsOf(t.all) ? "" : mine;
  return { kind: t.kind, target: t.kind === "person" ? keyOf(t.who) : t.id, scope: extra || part ? await short(`${extra}|${part}`) : "", said: await saidOf(b, t.lessons, r.typo) };
}
const WHERE = "kind = ?1 AND target_id = ?2 AND scope = ?3";
/** 有沒有存好的。chat＝正在接著聊。 */
export async function findBank(b: Base, s: Slot, question: string, chat: boolean): Promise<BankRow | null> {
  const word = wordOf(question);
  return chat && word.length < ALONE ? null : row<BankRow>(b.db, `SELECT * FROM ask_bank WHERE ${WHERE} AND word = ?4`, s.kind, s.target, s.scope, word);
}
export const isFresh = (x: Pick<BankRow, "pinned" | "said">, s: Slot): boolean => !!x.pinned || x.said === s.said;
/** 舊的那一份還可以先給他看：用到的每一筆現在都還在（下架、不給 AI 讀的就不行）。 */
export const stillFine = (x: BankRow, t: Target): boolean => {
  const now = new Set(t.lessons.map((l) => l.id));
  return parse<string[]>(x.uses_json, []).every((id) => now.has(id));
};

type Said = Pick<Row, "answer" | "cites_json" | "uses_json" | "more"> & { none: boolean };
/** 存一份新的（或換掉舊的）；換了內容，「有沒有幫助」重新算。回它的編號。 */
export async function keepBank(b: Base, s: Slot, question: string, x: Said, by: string, miss: boolean): Promise<string> {
  const got = await row<{ id: string }>(
    b.db,
    `INSERT INTO ask_bank (id, kind, target_id, scope, word, question, answer, cites_json, uses_json, more, said, none, first_id, at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)
     ON CONFLICT(kind, target_id, scope, word) DO UPDATE SET answer = ?7, cites_json = ?8, uses_json = ?9, more = ?10, said = ?11, none = ?12, hits = hits + 1, good = 0, bad = 0, updated_at = ?14 WHERE ask_bank.pinned = 0 RETURNING id`,
    newId("qa"), s.kind, s.target, s.scope, wordOf(question), question, x.answer, x.cites_json, x.uses_json, x.more, s.said, Number(x.none && miss), by, new Date().toISOString(),
  );
  if (!got) return "";
  await write(b.db, [st(b.db, "DELETE FROM ask_votes WHERE bank_id = ?", got.id)]);
  return got.id;
}
/** 用了存好的一次：記次數；問的問題被別人用滿幾次，送第一個問的人一次（後台打開才送）。 */
export async function usedBank(b: Base, x: BankRow, by: string, gift: boolean): Promise<void> {
  const other = Number(!!x.first_id && x.first_id !== by);
  const got = await row<{ used: number }>(b.db, "UPDATE ask_bank SET hits = hits + 1, used = used + ?2 WHERE id = ?1 RETURNING used", x.id, other);
  if (gift && other && got?.used === GIFT_AT && !x.first_id!.startsWith("guest:")) await giveGift(b, x.first_id!);
}
/** 最常問的三題，和這幾個建議問題裡哪幾題已經有答案了。 */
export async function shelf(c: Ctx, s: Slot, starts: readonly string[], r: AskRules): Promise<{ hot: string[]; ready: Set<string>; /** 有沒有存過任何一題。 */ some: boolean }> {
  if (!reuses(r, s.kind)) return { hot: [], ready: new Set(), some: false };
  const [some, hot, had] = await Promise.all([
    row(c.db, `SELECT 1 FROM ask_bank WHERE ${WHERE} LIMIT 1`, s.kind, s.target, s.scope),
    r.hot ? rows<Pick<BankRow, "question" | "word" | "pinned" | "said">>(c.db, `SELECT question, word, pinned, said FROM ask_bank INDEXED BY ask_bank_hot WHERE ${WHERE} AND hits > 1 ORDER BY hits DESC LIMIT 12`, s.kind, s.target, s.scope) : [],
    starts.length ? rows<Pick<BankRow, "word" | "pinned" | "said">>(c.db, `SELECT word, pinned, said FROM ask_bank WHERE ${WHERE} AND word IN (SELECT value FROM json_each(?4))`, s.kind, s.target, s.scope, JSON.stringify(starts.map(wordOf))) : [],
  ]);
  return { some: !!some, hot: hot.map((x) => x.question), ready: new Set([...hot, ...had].filter((x) => isFresh(x, s)).map((x) => x.word)) };
}
/** 後台改了答案：已經問過這一題的人，看到的也一起換。 */
export const spread = (b: Base, id: string, x: Pick<BankRow, "answer" | "cites_json" | "uses_json" | "more">): Stmt => st(b.db, "UPDATE asks SET answer = ?2, cites_json = ?3, uses_json = ?4, more = ?5 WHERE bank_id = ?1 AND state = 'done'", id, x.answer, x.cites_json, x.uses_json, x.more);
/** 拿存好的答案、固定回覆：沒有問 AI。 */
export const FREE: readonly AskHow[] = ["hit", "mine", "old", "paid", "fixed"];
export const isFilter = (x: unknown): x is BankFilter => x === "hot" || x === "fresh" || x === "bad" || x === "none";

/**
 * 「問 AI 某某」的題目：存在哪裡、這個人看得到哪幾題（杜杜龍 2026-12-29：扭蛋、全部題目，照哪一堂課分）。
 * AI 怎麼出題在 starts.ts，後台怎麼改在 qs-admin.ts。
 */
import { ASK_ANY, ASK_STARTS, type AskBag, guardWord, sameAsk } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import type { Lesson } from "../catalog/index.ts";
import type { Target } from "./target.ts";

export type QRow = { id: string; person_id: string; play: string; q: string; word: string; ai: number; edit_id: string | null; off: number; size: number; at: string };
/** 同一個人固定用同一個編號存。 */
export const keyOf = (ids: readonly string[]): string => [...ids].sort()[0] ?? "";
export const qWord = (q: string): string => sameAsk(q).toLowerCase();
/** 一個人的題目：自己加的在前面，再來是講得多的。以前用別的編號存的也找得到。 */
export const qsOf = (b: Base, ids: readonly string[]): Promise<QRow[]> =>
  rows<QRow>(b.db, "SELECT * FROM ask_qs INDEXED BY ask_qs_word WHERE person_id IN (SELECT value FROM json_each(?)) AND off = 0 ORDER BY ai, size DESC, at LIMIT 1000", JSON.stringify(ids));
export const groupOf = (l: Lesson) => ({ id: l.play, title: l.title, sub: l.course.title });

/** 他打得開的那幾堂的題目（問了才答得出來），照哪一堂分好；不到三題的用一般的補。問影片、問整堂課沒有自己的。 */
async function bagOf(c: Ctx, t: Target): Promise<AskBag> {
  const any = { id: "", title: ASK_ANY, sub: "" };
  const usual = (n: number) => ASK_STARTS[t.kind].slice(0, n).map((q) => ({ q, g: 0 }));
  if (t.kind !== "person") return { groups: [any], list: usual(9) };
  // 題目只是方便：讀不到不可以讓整頁打不開。
  const all = await qsOf(c, t.who).catch(() => []);
  const groups = [any, ...t.lessons.map(groupOf)];
  const at = new Map(groups.map((g, i) => [g.id, i]));
  const list = all.flatMap((x) => (at.has(x.play) ? [{ q: x.q, g: at.get(x.play)! }] : [])).sort((a, b) => a.g - b.g);
  const had = new Set(list.map((x) => sameAsk(x.q)));
  return { groups, list: [...usual(9).filter((x) => !had.has(sameAsk(x.q))).slice(0, Math.max(0, 3 - list.length)), ...list] };
}
/** 給這個人看的：問過的拿掉（沒回答成功的不算問過），碰到敏感話題的不給；空的那幾組不列。 */
export async function bagFor(c: Ctx, t: Target, key: string): Promise<AskBag> {
  if (!t.lessons.length) return { groups: [], list: [] };
  const [bag, rules, had] = await Promise.all([
    bagOf(c, t),
    c.settings("ask"),
    rows<{ question: string }>(c.db, "SELECT question FROM asks INDEXED BY asks_by WHERE member_id = ?1 AND kind = ?2 AND target_id IN (SELECT value FROM json_each(?3)) AND state <> 'failed' ORDER BY at DESC LIMIT 1000", key, t.kind, JSON.stringify(t.ids)).catch(() => []),
  ]);
  const asked = new Set(had.map((r) => sameAsk(r.question)));
  const list = bag.list.filter((x) => !asked.has(sameAsk(x.q)) && !guardWord(rules, x.q));
  const used = [...new Set(list.map((x) => x.g))];
  return { groups: used.map((g) => bag.groups[g]!), list: list.map((x) => ({ q: x.q, g: used.indexOf(x.g) })) };
}
/** 還沒開始聊時先放幾題當例子：每一堂輪流拿一題。 */
export function sampleOf(bag: AskBag, n: number): string[] {
  const by = bag.groups.map((_, g) => bag.list.filter((x) => x.g === g));
  const longest = Math.max(0, ...by.map((x) => x.length));
  return Array.from({ length: longest }, (_, i) => by.flatMap((x) => (x[i] ? [x[i].q] : []))).flat().slice(0, n);
}
/** 建議過的那幾題：自己就說得清楚，接在別的問題後面問也算一題新的。 */
export const suggested = async (c: Ctx, t: Target): Promise<Set<string>> => new Set([...(await bagOf(c, t)).list.map((x) => x.q), ...ASK_STARTS[t.kind]].map(sameAsk));

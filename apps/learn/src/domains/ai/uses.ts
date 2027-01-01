/**
 * 會員一天可以用幾次 AI（後台「AI 使用次數」）。先扣再做，沒有成功就退回來。
 * 每一個會員按的 AI 功能都要先過這一關；全站的每日額度（gate.ts）是另外一關，兩道都要過。
 */
import { AI_USES, type AiLeft, type AiUse, type Card, type Viewer, aiAllowance, aiDay, clockText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";

/** 誰在用：會員的名片；沒登入的給訪客編號。 */
export type User = { card: Card | Viewer | null; guest?: string | null };
export const keyOf = (u: User): string => u.card?.id ?? `guest:${u.guest ?? ""}`;

/** 另外送的次數（好問題獎勵、扭蛋連點），兩種「問 AI」共用；當天的用完才用。 */
const hasGift = (use: AiUse): boolean => use === "askPerson" || use === "askCourse";
export const giveGift = (b: Base, member: string, n = 1): Promise<unknown> => run(b.db, "INSERT INTO ai_gifts (member_id, n) VALUES (?1, ?2) ON CONFLICT(member_id) DO UPDATE SET n = n + ?2", member, n);

/** 今天是哪一天的次數：照後台設定幾點恢復（杜杜龍 2026-12-28：早上六點）。 */
export const countDay = async (b: Base, ms = b.ms): Promise<string> => aiDay(ms, (await b.settings("ask")).hour);
export async function leftOf(b: Base, u: User, uses: readonly AiUse[]): Promise<AiLeft[]> {
  const today = await countDay(b);
  const ask = await b.settings("ask");
  const gifts = !!u.card && uses.some(hasGift) && (ask.gift || ask.tapGift || (ask.tapRank && ask.rankGift));
  const [gift, rules, steps, used, extra] = await Promise.all([
    gifts ? row<{ n: number }>(b.db, "SELECT n FROM ai_gifts WHERE member_id = ?", keyOf(u)) : null,
    b.settings("aiUses"),
    ranksOf(b),
    rows<{ kind: string; n: number }>(b.db, "SELECT kind, n FROM ai_uses WHERE day = ? AND member_id = ?", today, keyOf(u)),
    u.card ? rows<{ kind: string; n: number }>(b.db, "SELECT kind, n FROM ai_extras WHERE member_id = ?", u.card.id) : [],
  ]);
  return uses.map((use) => {
    const max = aiAllowance(rules[use], u.card, steps, extra.find((x) => x.kind === use)?.n ?? 0, today);
    const n = Math.round((used.find((x) => x.kind === use)?.n ?? 0) * 10) / 10;
    return { use, label: AI_USES[use].label, unit: AI_USES[use].unit, max, used: n, left: max === null ? null : Math.max(0, Math.round((max - n) * 10) / 10) + (max > 0 && hasGift(use) ? (gift?.n ?? 0) : 0), unsure: !!(u.card && "unsure" in u.card && u.card.unsure) };
  });
}
/** 直接記上去（一邊做一邊算的，例如轉了幾分鐘）。 */
export const addUse = async (b: Base, u: User, use: AiUse, n: number): Promise<unknown> =>
  run(b.db, "INSERT INTO ai_uses (day, member_id, kind, n) VALUES (?1, ?2, ?3, MAX(0, ?4)) ON CONFLICT(day, member_id, kind) DO UPDATE SET n = MAX(0, n + ?4)", await countDay(b), keyOf(u), use, n);

/** 還給他一次：回答到一半中斷，過一陣子才發現的。at＝當時什麼時候用的。 */
export const giveBack = async (b: Base, key: string, use: AiUse, at: string): Promise<unknown> =>
  run(b.db, "UPDATE ai_uses SET n = MAX(0, n - 1) WHERE day = ? AND member_id = ? AND kind = ?", await countDay(b, Date.parse(at)), key, use);

/** 用一次：扣成功回「退回」的函式（AI 沒有回答成功時要叫它）；今天用完、不能用就直接說明。done＝用完了要說的話。 */
export async function takeUse(b: Base, u: User, use: AiUse, n = 1, done = ""): Promise<() => Promise<unknown>> {
  const [x] = await leftOf(b, u, [use]);
  const { max, unit, label, unsure, left } = x!;
  if (max !== null) {
    const got = max >= n && (await run(b.db, "INSERT INTO ai_uses (day, member_id, kind, n) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(day, member_id, kind) DO UPDATE SET n = n + ?4 WHERE n + ?4 <= ?5", await countDay(b), keyOf(u), use, n, max));
    if (!got && max > 0 && (left ?? 0) >= 1 && (await run(b.db, "UPDATE ai_gifts SET n = n - 1 WHERE member_id = ? AND n > 0", keyOf(u)))) return () => giveGift(b, keyOf(u));
    if (!got && unsure) return fail(503, "busy", "暫時查不到今天還有幾次，請稍後再試一次");
    if (!got && !u.card && !max) return fail(401, "login", "登入以後就可以用");
    if (!got) return max ? fail(429, "used_up", done || `今天的 ${max} ${unit}用完了，${clockText((await b.settings("ask")).hour)}恢復`) : fail(403, "no_ai", `你現在的獎銜還不能用「${label}」`);
  } else await addUse(b, u, use, n);
  return () => addUse(b, u, use, -n);
}

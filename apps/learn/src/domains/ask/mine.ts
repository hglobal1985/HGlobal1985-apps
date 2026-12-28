/** 聊天清單上的「AI 某某」：我問過哪幾位、最後聊到哪裡。只看自己問的，別人問的不會在這裡（杜杜龍 2026-12-27）。 */
import type { AskTalk, Card } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { allOf, rosterId, saysOf } from "../people/who.ts";
import { ranksOf } from "../../kernel/org.ts";
import type { Row } from "./board.ts";
import { rankBar } from "./target.ts";

const MOST = 100;
type Last = Pick<Row, "target_id" | "question" | "answer" | "state" | "at">;
export async function askTalks(c: Ctx, me: string): Promise<AskTalk[]> {
  // 只有一個 MAX 時，其他欄位就是最新那一題的。
  const list = await rows<Last>(c.db, `SELECT target_id, question, answer, state, MAX(at) AS at FROM asks INDEXED BY asks_by WHERE member_id = ? AND kind = 'person' GROUP BY target_id ORDER BY at DESC LIMIT ${MOST}`, me);
  if (!list.length) return [];
  const cat = await c.catalog();
  // 同一位可能有好幾種寫法、合併過的舊編號：只列最新的那一個。
  const seen = new Map<string, { r: Last; who: ReturnType<typeof allOf>[number] }>();
  for (const r of list) {
    const who = allOf(cat, r.target_id)[0];
    if (who && !seen.has(who.id)) seen.set(who.id, { r, who });
  }
  const [got, ranks, low] = await Promise.all([c.roster.cards([...seen.values()].map((x) => rosterId(x.who))).catch(() => null), ranksOf(c).catch(() => []), rankBar(c)]);
  const cards = got ?? new Map<string, Card>();
  // 獎銜不到的不列（問答紀錄留著，獎銜夠了就回來）。名片暫時讀不到時不知道獎銜，照列。
  const listed = [...seen.values()].filter(({ who }) => !got || !low(cards.get(rosterId(who)), allOf(cat, who.id)));
  return listed.map(({ r, who }) => {
    const card = cards.get(rosterId(who));
    const says = saysOf(card, who, ranks);
    return { id: who.id, face: { id: card?.id ?? who.id, name: says.name, avatar: card?.avatar ?? null }, ...(says.rankName ? { rank: says.rankName } : {}), text: (r.state === "done" ? r.answer : r.question).replace(/\s+/g, " ").slice(0, 80), at: r.at, ...(card?.founder ? { first: true as const } : {}) };
  });
}

/**
 * 打字找人：選上手、找會員、後台指派都用這一支。打名字的任何一段、公開代碼都找得到；
 * 打錯一個字（同音字）找不到完全一樣的，就給最像的，並註明「你是指這位嗎」。
 */
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { Card } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";
import { CARD_COLUMNS, CARD_FROM, type CardRow, toCard } from "../roster/card.ts";
import { warmUp } from "../roster/handler.ts";
import { PLATINUM } from "./rank-names.ts";
import { related, settingsOf } from "./settings.ts";

/** 每一種上手至少要多高的獎銜才出現在建議裡（還是可以自己打字填別人）。 */
const AT_LEAST: Record<string, string> = { platinum: PLATINUM, meeting: PLATINUM, diamond: "Diamond", crown: "Crown" };
/** 上手白金、上手鑽石：夫妻寫在一起；會後會小組可以只選一位。 */
const TOGETHER = new Set(["platinum", "diamond", "crown"]);
export type Suggestion = { id: string; name: string; sub: string; avatar: string | null; registered: boolean; /** 名字不完全一樣：畫面寫「你是指這位嗎」。 */ close?: true };
type Found = CardRow & { label: string | null };

const LABEL = "(SELECT n.name FROM person_names n WHERE n.member_id = p.id AND n.kind = 'couple' LIMIT 1) AS label";
const end = (x: string): string => `${x}\u{10FFFF}`;

export async function suggestPeople(c: Ctx, me: Pick<Card, "id" | "spouse" | "center">, q: { text?: unknown; kind?: unknown; limit?: unknown }): Promise<{ list: Suggestion[] }> {
  const text = norm(typeof q.text === "string" ? q.text : "").slice(0, 30);
  if (!text) return { list: [] };
  const kind = String(q.kind ?? "");
  const limit = Math.min(30, Math.max(1, Math.trunc(Number(q.limit) || 8)));
  const { ladder } = await warmUp(c.roster);
  const min = ladder.ranks.find((r) => r.code === AT_LEAST[kind])?.level ?? 0;
  const not = [me.id, me.spouse ?? me.id];
  const find = (cond: string, ...args: SqlValue[]) =>
    rows<Found>(c.roster, `SELECT ${CARD_COLUMNS}, ${LABEL} FROM ${CARD_FROM} WHERE p.id IN (${cond}) AND p.state = 'ok' AND p.id NOT IN (?, ?) ${min ? "AND r.level >= ?" : ""} ORDER BY p.registered DESC, r.level DESC, p.id LIMIT 60`, ...args, ...not, ...(min ? [min] : []));
  // 改過名字的人：整個舊名字打對了也找得到
  let list = await find("SELECT t.member_id FROM person_parts t WHERE t.part >= ? AND t.part < ? UNION SELECT n.member_id FROM person_names n WHERE n.norm = ? AND n.kind = 'old'", text, end(text), text);
  // 「人名關聯規則」頁設的特殊關聯詞：打其中一個，同一組的其他名字也列出來
  for (const name of related((await settingsOf(c)).name_rules, text)) list.push(...(await find("SELECT member_id FROM person_names WHERE norm = ?", norm(name))).filter((x) => !list.some((y) => y.id === x.id)));
  let close = false;
  const letters = [...new Set(text)].slice(0, 6);
  if (!list.length && letters.length > 1) {
    // 每一個字各找一次，至少要對到一半以上的字
    const each = letters.map(() => "SELECT ? AS ch, t.member_id FROM person_parts t WHERE t.part >= ? AND t.part < ?").join(" UNION ALL ");
    list = await find(`SELECT member_id FROM (${each}) GROUP BY member_id HAVING COUNT(DISTINCT ch) >= ? ORDER BY COUNT(DISTINCT ch) DESC LIMIT 60`, ...letters.flatMap((x) => [x, x, end(x)]), Math.max(2, Math.ceil(letters.length / 2)));
    close = true;
  }
  const seen = new Set<string>();
  const cards = list
    .map((x) => ({ x, card: toCard(c.issuer, ladder, x) }))
    .sort((a, b) => score(b, text, me, kind) - score(a, text, me, kind))
    // 夫妻寫在一起時，兩個人只列一次
    .filter(({ card }) => !(TOGETHER.has(kind) && card.spouse && seen.has(card.spouse)) && !!seen.add(card.id));
  return {
    list: cards.slice(0, limit).map(({ x, card }) => ({
      id: card.id, name: TOGETHER.has(kind) && x.label ? x.label : card.name, sub: [card.rankName, card.center?.name, card.registered ? null : "還沒註冊"].filter(Boolean).join(" · "), avatar: card.avatar, registered: card.registered, ...(close ? { close: true as const } : {}),
    })),
  };
}
/** 名字完全一樣的最前面；會後會小組同中心的優先；再來是已經註冊的、獎銜高的。 */
const score = ({ card }: { card: Card }, text: string, me: Pick<Card, "center">, kind: string): number =>
  (norm(card.name) === text ? 10_000 : 0) + (kind === "meeting" && card.center && card.center.id === me.center?.id ? 5000 : 0) + (card.registered ? 1000 : 0) + card.rankLevel / 10;

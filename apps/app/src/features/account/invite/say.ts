/** 邀請傳出去的字、邀請卡怎麼寫（純計算）。 */
import type { FormView, InviteCard } from "@shared/id-api.ts";
import { dayDiff, twDay } from "@shared/time.ts";

export const inviteText = (by: string, url: string): string => `${by} 邀請你加入寰宇行動大學\n課程影片、資料和活動都在這裡，用 LINE、Google 或 Apple 就能登入。\n${url}`;
export const cardText = (card: Pick<InviteCard, "name">, by: string, url: string): string => `${card.name ? `${card.name}，` : ""}${by} 邀請你加入寰宇行動大學\n資料已經先幫你填好了，打開登入就能用。\n${url}`;
export const cardTitle = (card: Pick<InviteCard, "name">): string => (card.name ? `給${card.name}的邀請卡` : "邀請卡");

/** 「安麗事業經營者・示範一中心・白金」 */
export function cardFills(form: Pick<FormView, "identities" | "centers" | "ranks">, card: Pick<InviteCard, "identity" | "unit" | "rank">): string {
  const who = form.identities.find((x) => x.value === card.identity)?.label;
  const center = form.centers.find((x) => x.id === card.unit)?.name;
  const rank = form.ranks.find((x) => x.code === card.rank)?.name;
  return [who, center, rank].filter(Boolean).join("・");
}
/** 「還沒有人用・剩 12 天」「2 位用過・還可以用 3 次」「用完了」 */
export function cardState(card: Pick<InviteCard, "uses" | "max_uses" | "expires_at" | "ended_at" | "alive">, now: number = Date.now()): string {
  const used = card.uses ? (card.max_uses > 1 ? `${card.uses} 位用過` : "用過了") : "還沒有人用";
  if (!card.alive) return card.ended_at ? "已停用" : card.uses >= card.max_uses ? (card.max_uses > 1 ? `${card.uses} 位都用過了` : "用過了") : "過期了";
  const days = card.expires_at ? dayDiff(twDay(now), twDay(Date.parse(card.expires_at))) : null;
  return [used, card.max_uses > 1 ? `還可以用 ${card.max_uses - card.uses} 次` : "", days === null ? "" : days < 1 ? "今天到期" : `剩 ${days} 天`].filter(Boolean).join("・");
}

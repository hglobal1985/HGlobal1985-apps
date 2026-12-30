/** 審核：同一個人的中心和獎銜排在一起；旁邊的對照寫成一句一句（純計算，測試看 tests/members-admin.test.ts）。 */
import type { Review } from "@shared/id-api.ts";

export type Ask = { member: Review["member"]; items: Review[]; since: string; hints: Review["hints"] };
export const FIELD_SAY: Record<string, string> = { center: "中心", rank: "獎銜", consumer: "安麗會員消費者" };

/** 等最久的排最前面。 */
export function byMember(list: readonly Review[]): Ask[] {
  const by = new Map<string, Ask>();
  for (const r of [...list].sort((a, b) => a.since.localeCompare(b.since))) {
    const had = by.get(r.member.id);
    if (had) had.items.push(r);
    else by.set(r.member.id, { member: r.member, items: [r], since: r.since, hints: r.hints });
  }
  return [...by.values()];
}
export type Hint = { tone: "good" | "warn" | "plain"; text: string };
/** 幫忙看的：綠的是對得上、橘的是要多看一眼。系統只寫出來，不會自己按。 */
export function hintsOf(a: Pick<Ask, "hints">): Hint[] {
  const { book, sameNumber, invitedBy, platinum, diamond, spouse } = a.hints;
  return [
    book ? { tone: "good", text: `人名簿有他${[book.rank, book.center].some(Boolean) ? `：${[book.rank, book.center].filter(Boolean).join("・")}` : ""}` } : { tone: "plain", text: "人名簿沒有他" },
    ...(sameNumber.length ? [{ tone: "warn" as const, text: `編號和 ${sameNumber.map((x) => x.name).join("、")} 一樣` }] : []),
    ...(invitedBy ? [{ tone: invitedBy.sameCenter ? ("good" as const) : ("plain" as const), text: `${invitedBy.name}邀請${invitedBy.sameCenter ? "（同一個中心）" : ""}` }] : []),
    ...(platinum ? [{ tone: "plain" as const, text: `上手白金 ${platinum}` }] : []),
    ...(diamond ? [{ tone: "plain" as const, text: `上手鑽石 ${diamond}` }] : []),
    ...(spouse ? [{ tone: "plain" as const, text: `配偶 ${spouse}` }] : []),
  ];
}
/** 退回時常用的原因：他會收到通知，看得到這句話。 */
export const WHY = ["中心不對，請再確認一次", "獎銜不對，請再確認一次", "我們不認識這位，請先找你的中心確認"];

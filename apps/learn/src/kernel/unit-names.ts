/**
 * 中心名稱（杜杜龍 2026-12-29 永久）：會員中心登記的名字後面帶數字代碼（「示範中心 288」），每一頁都只寫「示範中心」。
 * 名冊給的名片和單位在這裡就換好，每個畫面不用另外處理；登記的全名留在 full，只有後台改名字、認舊網址用得到。
 */
import type { Roster, ViewerAnswer } from "../../../../packages/member-kit/src/types.ts";
import { centerTitle, type Card, type Unit } from "../shared.ts";

/** 名片上的中心。Viewer（登入抄本裡的那一份）也用它：抄本可能是還沒換過的舊資料。 */
export function plainCenter<T extends Pick<Card, "center">>(x: T): T {
  const name = x.center ? centerTitle(x.center.name) : "";
  return x.center && name !== x.center.name ? { ...x, center: { ...x.center, name } } : x;
}
/** 系統、總部的名字照原樣：只有中心帶代碼。 */
export function plainUnit(u: Unit): Unit {
  const name = u.kind === "center" ? centerTitle(u.name) : u.name;
  return name === u.name ? u : { ...u, name, full: u.full ?? u.name };
}
/** 會員中心登記的全名。 */
export const fullName = (u: Pick<Unit, "name" | "full">): string => u.full ?? u.name;

const answer = (a: ViewerAnswer): ViewerAnswer => ({ ...a, card: plainCenter(a.card) });
export function withUnitNames(roster: Roster): Roster {
  const one = (u: Unit | null): Unit | null => u && plainUnit(u);
  return {
    ...roster,
    viewer: async (id) => {
      const a = await roster.viewer(id);
      return a && answer(a);
    },
    cards: async (ids) => new Map([...(await roster.cards(ids))].map(([id, c]) => [id, plainCenter(c)])),
    card: async (id) => {
      const c = await roster.card(id);
      return c && plainCenter(c);
    },
    people: async (q) => (await roster.people(q)).map(plainCenter),
    filter: async (q) => {
      const page = await roster.filter(q);
      return { ...page, cards: page.cards.map(plainCenter) };
    },
    units: async () => (await roster.units()).map(plainUnit),
    unit: async (id) => one(await roster.unit(id)),
  };
}

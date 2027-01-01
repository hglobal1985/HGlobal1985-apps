/**
 * 中心名稱（杜杜龍 2026-12-29 永久）：會員中心登記的名字後面帶數字代碼（「示範中心 288」），每一頁都只寫「示範中心」。
 * 名冊給的名片和單位在這裡就換好，每個畫面不用另外處理；登記的全名留在 full，只有後台改名字、認舊網址用得到。
 */
import type { Roster, ViewerAnswer } from "../../../../packages/member-kit/src/types.ts";
import { centerTitle, type Card, inOurSystem, type Unit, UNIT_SEP, underName } from "../shared.ts";

/** 名片上的中心。Viewer（登入抄本裡的那一份）也用它：抄本可能是還沒換過的舊資料。 */
export function plainCenter<T extends Pick<Card, "center" | "system">>(x: T): T {
  const plain = x.center ? centerTitle(x.center.name) : "";
  const name = plain && x.system && !inOurSystem(x) && !plain.includes(UNIT_SEP) ? underName(x.system, plain) : plain;
  return x.center && name !== x.center.name ? { ...x, center: { ...x.center, name } } : x;
}
/** 系統、總部的名字照原樣：只有中心帶代碼。 */
export function plainUnit(u: Unit): Unit {
  const name = u.kind === "center" ? centerTitle(u.name) : u.name;
  return name === u.name ? u : { ...u, name, full: u.full ?? u.name };
}
/** 別的系統底下的中心換成 branch、名字前面寫系統：這樣全站只要寫 kind === "center" 的地方，都只會是寰宇的教育中心。 */
export function plainUnits(list: readonly Unit[]): Unit[] {
  const systems = new Map(list.flatMap((u) => (u.kind === "system" ? [[u.id, u.name] as const] : [])));
  return list.map((u) => {
    const system = systems.get(u.parent ?? "");
    return u.kind === "center" && system && !inOurSystem({ system }) ? { ...u, kind: "branch", name: underName(system, centerTitle(u.name)), full: u.full ?? u.name } : plainUnit(u);
  });
}
/** 會員中心登記的全名。 */
export const fullName = (u: Pick<Unit, "name" | "full">): string => u.full ?? u.name;

const answer = (a: ViewerAnswer): ViewerAnswer => ({ ...a, card: plainCenter(a.card) });
export function withUnitNames(roster: Roster): Roster {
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
    units: async () => plainUnits(await roster.units()),
    unit: async (id) => {
      const u = await roster.unit(id);
      return u && (plainUnits(await roster.units()).find((x) => x.id === u.id) ?? plainUnit(u));
    },
  };
}

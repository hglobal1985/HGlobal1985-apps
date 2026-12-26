/** 聽課模式（/listen）：要聽的一筆長什麼樣子、清單怎麼排（純計算，測試在 tests/listen.test.ts）。 */
import type { Tile } from "../walk/tile.ts";

/** course＝在哪一門課聽的；dark＝關掉螢幕也會繼續（還沒有聲音檔的 YouTube 影片不行）；pct＝聽過幾成。 */
export type Heard = { tile: Tile; course: string; dark: boolean; pct: number };
/** GET /listen。sure＝false：會員中心一時沒回答，沒列出來的不一定是不能聽，手機裡的先不要拿掉。 */
export type HeardList = { items: Heard[]; sure: boolean };
/** GET /listen/more：讓他挑的。resume＝聽到一半的；fresh＝最新的。 */
export type ListenMore = { resume: Heard[]; fresh: Heard[] };
/** 存在手機裡的清單。at＝聽到哪一筆（教材編號）；who＝是誰的（空的＝還沒登入時加的）。 */
export type Heards = { items: Heard[]; at: string | null; who: string };
/** 清單最多幾筆。 */
export const MOST_HEARD = 100;

const spot = (list: readonly Heard[], id: string | null): number => list.findIndex((x) => x.tile.id === id);
/** 太長的時候先丟聽過的（在現在這一筆前面的），再丟最後面的。 */
function cut(list: Heard[], now: string | null): Heard[] {
  const over = list.length - MOST_HEARD;
  return over > 0 ? list.slice(Math.min(over, Math.max(0, spot(list, now)))).slice(0, MOST_HEARD) : list;
}
/** 現在就聽這一批：排在最前面，原本還沒聽到的接在後面。同一筆只留一次。 */
export function hearNow(list: readonly Heard[], now: string | null, add: readonly Heard[]): Heard[] {
  const mine = new Set(add.map((x) => x.tile.id));
  return cut([...add, ...list.slice(spot(list, now) + 1).filter((x) => !mine.has(x.tile.id))], null);
}
/** 排到最後面；已經在清單裡的留在原來的位置。 */
export function hearLater(list: readonly Heard[], now: string | null, add: readonly Heard[]): Heard[] {
  const had = new Set(list.map((x) => x.tile.id));
  return cut([...list, ...add.filter((x) => !had.has(x.tile.id))], now);
}
/** 下一筆、上一筆。現在這一筆已經從清單拿掉的，下一筆就是第一筆。 */
export const nextHeard = (list: readonly Heard[], now: string | null): Heard | null => list[spot(list, now) + 1] ?? null;
export const lastHeard = (list: readonly Heard[], now: string | null): Heard | null => list[spot(list, now) - 1] ?? null;
/** 名稱和封面換成新的，順序照手機裡排的；伺服器確定現在不能聽的拿掉。 */
export function freshHeard(list: readonly Heard[], now: HeardList): Heard[] {
  const by = new Map(now.items.map((x) => [x.tile.id, x]));
  return list.flatMap((x) => by.get(x.tile.id) ?? (now.sure ? [] : x));
}
/** 換了人用這支手機：上一個人的清單不留給他看；還沒登入時加的，登入以後就是他的。 */
export const ownHeard = (q: Heards, who: string): Heards => (q.who === who ? q : q.who ? { items: [], at: null, who } : { ...q, who });

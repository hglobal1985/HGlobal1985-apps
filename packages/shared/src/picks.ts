/** 個人頁上的「主推」：會員自己挑幾份清單、幾門課推薦給大家（杜杜龍 2026-12-12 個人名片）。 */
import type { Tile } from "./walk/tile.ts";
import type { ListHead } from "./walk/list.ts";

export const PICK_MAX = { lists: 6, courses: 6 } as const;
export type Picks = { lists: ListHead[]; courses: Tile[] };
/** can＝可以挑的：自己的清單；報名過、學過、自己上台的課（要有連結才能看的課不可以推薦，別人點了也進不去）。 */
export type MyPicks = Picks & { can: Picks };

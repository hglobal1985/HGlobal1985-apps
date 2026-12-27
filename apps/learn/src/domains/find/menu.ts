/** 找課每一區右邊的封面。課程、品牌、中心在 heads.ts；這裡是另外幾區，一樣有封面、一樣在原地打開（杜杜龍 2026-12-27：每一區做法完全一樣）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import { type BigTile, type MenuTile, dayText } from "../../shared.ts";
import { groupsOf, myFolders } from "../albums/book.ts";
import type { Course } from "../catalog/index.ts";
import { tagTiles } from "../depot/menu.ts";
import { newestFiles } from "../locker/feed.ts";
import { recipesOn } from "../recipes/data.ts";
import { starSays, starsOf } from "./people.ts";

/** 可以一直加的那幾區（食譜、LINE頻道）最多先放幾格；全部的在它自己的頁面。 */
const MOST = 60;
const CLOUD = 24;
/** 寰宇明星每次進來順序都隨機（在手機上排），所以要整份給，獎銜低的才輪得到。 */
const STARS = 400;

/** 大卡（課程、品牌、中心）→ 找課的一格。 */
export const toMenu = ({ minutes: _, ...t }: BigTile): MenuTile => ({ ...t, note: t.kind === "course" ? (t.on ? dayText(t.on) : t.lessons ? `${t.lessons} 個教材` : "") : t.courses ? `${t.courses} 門課` : t.lessons ? `${t.lessons} 個教材` : "" });

export async function albumMenu(c: Ctx): Promise<MenuTile[]> {
  return (await groupsOf(c, await myFolders(c))).map((x) => ({ kind: "album", id: x.key, path: x.path, title: x.title, pic: x.pics[0] ?? null, logo: false, tint: "", on: null, note: `${x.photos} 張` }));
}
export async function recipeMenu(c: Ctx): Promise<{ count: number; tiles: MenuTile[] }> {
  const all = await recipesOn(c);
  return { count: all.length, tiles: all.slice(0, MOST).map((r) => ({ kind: "recipe", id: r.id, path: r.path, title: r.title, pic: r.pic, logo: false, tint: "", on: null, note: r.kind.name })) };
}
/** 人的照片放進橫的封面時，從上面多少開始看。 */
export const FACE_Y = 0.18;
/** 檔案照品牌和分類放：檔案最多的在前面。 */
export const fileMenu = (c: Ctx): Promise<MenuTile[]> => tagTiles(c);
/** 要問會員中心的那兩區最多等這麼久，其他幾區不等它。 */
const WAIT = 400;
/** 讀不到、太慢就先空著（畫面放「打開○○」），其他幾區照樣出來；問到的會記著，下一次就有。 */
async function soon(c: Ctx, what: string, ask: () => Promise<MenuTile[]>): Promise<MenuTile[]> {
  const work = ask().catch((e: unknown) => (console.error(`找課：${what}讀不到`, (e as Error).message), []));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((ok) => (timer = setTimeout(() => ok(null), WAIT)));
  const got = await Promise.race([work, late]);
  clearTimeout(timer);
  if (got) return got;
  c.after(work, `找課的${what}`);
  return [];
}
/** 會員最新分享、這個人看得到的檔案。 */
export const cloudMenu = (c: Ctx): Promise<MenuTile[]> =>
  soon(c, "LINE頻道", async () => {
    const ids = await newestFiles(c, CLOUD);
    const by = await tilesOf(c, ids.map((id) => ({ kind: "file" as const, id })));
    return ids.flatMap((id): MenuTile[] => {
      const t = by.get(`file:${id}`);
      return t ? [{ kind: "file", id: t.id, path: t.path, title: t.title, pic: t.pic, logo: false, tint: t.tint, on: t.on, note: t.sub }] : [];
    });
  });
/** 寰宇明星：上台分享過的寰宇夥伴，圓形的照片、疊獎章，下面寫傳統職業（杜杜龍 2026-12-27：獎銜不寫字）。 */
/** mine＝我訂閱了哪些（「種類:編號」）。 */
export const peopleMenu = (c: Ctx, mine: ReadonlySet<string>): Promise<MenuTile[]> =>
  soon(c, "寰宇明星", async () =>
    (await starsOf(c)).filter((x) => x.ours).slice(0, STARS).map((x) => ({ kind: "person", id: x.p.id, path: x.path, title: x.says.name, pic: x.pic ? { src: x.pic, ratio: 1, y: FACE_Y } : null, logo: false, tint: "", on: null, note: x.says.titles.join("、"), who: starSays(x), followed: !!x.card && mine.has(`channel:${x.card.id}`) })),
  );

/** 新的在前；同一天的照課程編號。 */
export const lately = (list: readonly Course[]): Course[] => [...list].sort((a, b) => (b.starts ?? b.createdAt).slice(0, 10).localeCompare((a.starts ?? a.createdAt).slice(0, 10)) || b.no - a.no);

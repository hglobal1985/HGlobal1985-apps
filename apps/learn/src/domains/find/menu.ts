/** 找課每一區右邊的封面。課程、品牌、中心在 heads.ts；這裡是另外六區，一樣有封面、一樣在原地打開（杜杜龍 2026-12-27：十區做法完全一樣）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import { type BigTile, type MenuTile, type Tile, dayText, SITES } from "../../shared.ts";
import { groupsOf, myFolders } from "../albums/book.ts";
import type { Course, Lesson } from "../catalog/index.ts";
import { tagTiles } from "../depot/menu.ts";
import { newestFiles } from "../locker/feed.ts";
import { recipesOn } from "../recipes/data.ts";
import { lessonTile } from "./tiles.ts";

/** 可以一直加的那幾區（食譜、我的上台、雲端）最多先放幾格；全部的在它自己的頁面。 */
const MOST = 60;
const CLOUD = 24;

/** 大卡（課程、品牌、中心）→ 找課的一格。 */
export const toMenu = ({ minutes: _, ...t }: BigTile): MenuTile => ({ ...t, note: t.kind === "course" ? (t.on ? dayText(t.on) : t.lessons ? `${t.lessons} 個教材` : "") : t.courses ? `${t.courses} 門課` : t.lessons ? `${t.lessons} 個教材` : "" });
const flat = (t: Tile, kind: "lesson" | "file", note: string): MenuTile => ({ kind, id: t.id, path: t.path, title: t.title, pic: t.pic, logo: false, tint: t.tint, on: t.on, note });

/** 我上台分享的每一堂，新的在前。 */
export async function mineMenu(c: Ctx, lessons: readonly Lesson[]): Promise<MenuTile[]> {
  const g = await c.gate();
  const day = (l: Lesson): string => l.on ?? l.course.starts ?? l.course.createdAt.slice(0, 10);
  return [...lessons].sort((a, b) => day(b).localeCompare(day(a))).slice(0, MOST).map((l) => flat(lessonTile(g, l), "lesson", dayText(day(l))));
}
export async function albumMenu(c: Ctx): Promise<MenuTile[]> {
  return (await groupsOf(c, await myFolders(c))).map((x) => ({ kind: "album", id: x.key, path: x.path, title: x.title, pic: x.pics[0] ?? null, logo: false, tint: "", on: null, note: `${x.photos} 張` }));
}
export async function recipeMenu(c: Ctx): Promise<{ count: number; tiles: MenuTile[] }> {
  const all = await recipesOn(c);
  return { count: all.length, tiles: all.slice(0, MOST).map((r) => ({ kind: "recipe", id: r.id, path: r.path, title: r.title, pic: r.pic, logo: false, tint: "", on: null, note: r.kind.name })) };
}
/** 檔案照品牌和分類放：檔案最多的在前面。 */
export const fileMenu = (c: Ctx): Promise<MenuTile[]> => tagTiles(c);
/** 雲端那一區要問會員中心誰是上下線：最多等這麼久，其他九區不等它。 */
const WAIT = 400;
/** 會員最新分享、這個人看得到的檔案。讀不到、太慢就先空著（畫面放「打開雲端頻道」），其他九區照樣出來；問到的會記著，下一次就有。 */
export async function cloudMenu(c: Ctx): Promise<MenuTile[]> {
  const work = (async (): Promise<MenuTile[]> => {
    const ids = await newestFiles(c, CLOUD);
    const by = await tilesOf(c, ids.map((id) => ({ kind: "file" as const, id })));
    return ids.flatMap((id) => {
      const t = by.get(`file:${id}`);
      return t ? [flat(t, "file", t.sub)] : [];
    });
  })().catch((e: unknown) => (console.error("找課：雲端頻道讀不到", (e as Error).message), []));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((ok) => (timer = setTimeout(() => ok(null), WAIT)));
  const got = await Promise.race([work, late]);
  clearTimeout(timer);
  if (got) return got;
  c.after(work, "找課的雲端頻道");
  return [];
}
/** 繳作業是另外一個網站：只有一格，按了就過去。 */
export const homeworkMenu = (): MenuTile[] => [{ kind: "link", id: "homework", path: SITES.homework, title: "打開繳作業", pic: null, logo: false, tint: "", on: null, note: "同一個帳號直接進去" }];

/** 新的在前；同一天的照課程編號。 */
export const lately = (list: readonly Course[]): Course[] => [...list].sort((a, b) => (b.starts ?? b.createdAt).slice(0, 10).localeCompare((a.starts ?? a.createdAt).slice(0, 10)) || b.no - a.no);

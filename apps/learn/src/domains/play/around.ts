/** 課程頁旁邊的東西：主辦的中心、在哪裡上課、各區塊的活動照片。 */
import { type AlbumShot, type CoursePage, downloadLabel, lookLabel, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { artReel } from "../albums/art.ts";
import { blockRows } from "../albums/book.ts";
import { photoOf } from "../albums/photos.ts";
import type { CourseGate } from "../catalog/index.ts";
import { brandPath, centerPath, courseCover } from "../catalog/index.ts";
import type { Catalog, Course } from "../catalog/types.ts";
import { bookOf, centersList, infoOf, nameOf } from "../centers/data.ts";

/** 活動資訊裡從目錄就知道的：分類、品牌、誰可以看、誰可以下載。 */
export const factsOn = (g: CourseGate, x: Course): CoursePage["info"] => ({
  cats: x.cats, brands: x.brands.map((b) => ({ name: b.name, path: brandPath(b) })), updated: twDay(Date.parse(x.updatedAt)), ...g.openTo(x),
  look: [...x.items, ...x.full].some((l) => l.files.length) && g.lookRule(x).who !== "guest" ? lookLabel(g.lookRule(x)) : "",
  download: [...x.items, ...x.full].some((l) => l.asFile || l.files.some((f) => f.kind === "file")) ? `${downloadLabel(g.downloadRule(x))}${x.downloadEnrolled ? "，報名通過的也可以" : ""}` : "",
});
type Around = Pick<CoursePage, "hosts" | "place" | "photos" | "photoSec" | "reel">;
export async function aroundOf(c: Ctx, cat: Catalog, g: CourseGate, x: Course): Promise<Around> {
  const [place, photos, { photoSec, reel: how }, book] = await Promise.all([placeOf(c, x), photosOf(c, g, x), c.settings("album"), bookOf(c)]);
  // 沒有影片可以看的課：活動照片也放進來一起播。
  const plays = [...x.items, ...x.full].some((l) => l.media && !l.asFile);
  const reel = artReel(`c-${x.id}`, `/album/course/${x.id}`, x.title, x.art, courseCover(x), book.shapes, { sec: photoSec, ...how }, plays ? [] : photos.shots);
  return { hosts: x.hosts.map((h) => ({ name: h.name, path: h.unit ? centerPath(cat, h.unit) : null })), place, photos: photos.list, photoSec, ...(reel ? { reel } : {}) };
}
/** 在自己的中心辦的，用中心填好的地址；借別的場地就用課程寫的地點。設定成不顯示地點的就都不寫。 */
async function placeOf(c: Ctx, x: Course): Promise<Around["place"]> {
  const last = x.ends ?? x.starts;
  if (!c.viewer || x.online || x.noLocation || !last || twDay(Date.parse(last)) < twDay(c.ms)) return null;
  const [book, units] = await Promise.all([bookOf(c), centersList(c)]);
  for (const h of x.hosts) {
    const u = units.find((y) => y.id === h.unit);
    if (!u) continue;
    const info = infoOf(book, u.id);
    if (info.address && (!x.place || [u.name, nameOf(book, u), h.name, info.address].some((s) => s && (s.includes(x.place) || x.place.includes(s))))) return { address: info.address };
  }
  return x.place ? { address: x.place } : null;
}
async function photosOf(c: Ctx, g: CourseGate, x: Course): Promise<{ list: Around["photos"]; shots: AlbumShot[] }> {
  if (!x.blocks.length) return { list: [], shots: [] };
  const [rows, set] = await Promise.all([blockRows(c), c.settings("album")]);
  if (set.groups.some((s) => s.key === "block" && s.hidden)) return { list: [], shots: [] };
  const open = x.blocks.flatMap((b) => {
    const mine = rows.filter((r) => r.target_id === b.id);
    if (!mine.length || !g.block(b).open) return [];
    // 相簿認得用區塊編號寫的網址。
    return [{ path: `/album/block/${b.id}`, title: b.title || x.title, mine: mine.map(photoOf) }];
  });
  return {
    list: open.map(({ mine, ...o }) => ({ ...o, count: mine.length, pics: mine.slice(0, 4).map((p) => p.pic) })),
    shots: open.flatMap((o) => o.mine.filter((p) => !p.video).slice(0, 12).map((p): AlbumShot => ({ id: p.id, path: `${o.path}/${p.id}`, pic: p.pic, video: null, seconds: 0, title: o.title, on: p.on, at: p.at }))),
  };
}

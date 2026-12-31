/** 找課每一區的「全部」（課程、安麗資源、品牌、教育中心）：一面牆，一格一張，照標籤挑。其他幾區有自己的頁。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type BigTile, type HeadKey, isSuper, REGION_NAMES, twDay, type Wall, type WallTile } from "../../shared.ts";
import { type Course, courseCard } from "../catalog/index.ts";
import { UNSORTED } from "../studio/rules.ts";
import { bandTiles, brandsOf, brandTile, centerCards, courseTileBig, needOf, shown } from "./heads.ts";

const OTHER = "其他";
const tileOf = (t: BigTile, tags: readonly string[], note: string, words = ""): WallTile => ({ kind: t.kind, id: t.id, path: t.path, title: t.title, pic: t.pic, logo: t.logo, tint: t.tint, on: t.kind === "course" ? t.on : null, note, tags: tags.length ? [...new Set(tags)] : [OTHER], words });
const seriesOf = (x: Course): string => (x.series && x.series.name !== UNSORTED ? x.series.title || x.series.name : "");
/** 標籤：最多張的在前面，「其他」永遠最後。 */
function tagsOf(tiles: readonly WallTile[]): string[] {
  const n = new Map<string, number>();
  for (const k of tiles.flatMap((t) => t.tags)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].sort((a, b) => Number(a[0] === OTHER) - Number(b[0] === OTHER) || b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant")).map(([k]) => k);
}
export async function wallOf(c: Ctx, head: HeadKey): Promise<Wall> {
  const [cat, n] = await Promise.all([c.catalog(), needOf(c)]);
  if (head === "centers") {
    const cards = await centerCards(c, n, cat);
    // 自己的中心排第一個；其他照會員中心的順序。
    const tiles = cards.sort((a, b) => Number(b.mine) - Number(a.mine)).map(({ tile, region, mine }): WallTile => ({ ...tileOf(tile, [region], ""), ...(mine ? { mine } : {}) }));
    return { tags: REGION_NAMES.filter((r) => tiles.some((t) => t.tags.includes(r))), tiles };
  }
  const list = shown(n.g, cat.list, twDay(c.ms)).sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? ""));
  const mine = list.filter((x) => x.head === head);
  if (head !== "brands") {
    const tiles = mine.map((x) => ({ gate: courseCard(c, n.g, x).gate, ...tileOf(courseTileBig(n, x), seriesOf(x) ? [seriesOf(x)] : [], seriesOf(x), [...x.cats, ...x.brands.map((b) => b.name), ...x.hosts.map((h) => h.name)].join(" ")) }));
    return { tags: tagsOf(tiles), tiles };
  }
  const books = brandsOf(n.g, cat.brands.values(), list);
  // 還沒選品牌的課也要找得到：放在品牌後面（和找課那一區一樣）。
  const loose = mine.filter((x) => ![...books.values()].some((l) => l.includes(x)));
  const tiles = [...[...books].map(([b, l]) => tileOf(brandTile(n, b, l), b.cats, "")), ...bandTiles(n, loose, isSuper(c.viewer)).map((t) => tileOf(t, [], ""))];
  return { tags: tagsOf(tiles), tiles };
}

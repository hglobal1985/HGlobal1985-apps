/** 找課的「課程檔案下載」：每一個標籤（品牌、分類）一格封面。每個人看到的一樣，所以記五分鐘、大家共用；打不打得開裡面的檔案，打開以後才照每個人的身分看。 */
import type { MenuTile, Pic } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { courseCover } from "../catalog/cards.ts";
import type { Catalog } from "../catalog/types.ts";
import { shelfOf } from "./items.ts";
import { counted, countTags } from "./page.ts";

type Kept = { cat: Catalog; tiles: MenuTile[] };
const KEEP = 300_000;

export async function tagTiles(c: Ctx): Promise<MenuTile[]> {
  const cat = await c.catalog();
  const had = c.mem.note<Kept>("depot.menu");
  if (had?.cat === cat) return had.tiles;
  const s = await shelfOf(c);
  const items = s.items.filter(counted).sort((a, b) => b.at.localeCompare(a.at));
  const n = countTags(items);
  const used = new Set<string>();
  /** 沒有自己的圖的標籤，用裡面最新那一門課的封面；盡量不要和前面的標籤同一張。 */
  const cover = (no: number): Pic | null => {
    const pics = items.filter((x) => x.tags.has(no)).flatMap((x) => x.uses.flatMap((u) => courseCover(u.l.course) ?? []));
    const pic = pics.find((p) => !used.has(p.src)) ?? pics[0] ?? null;
    if (pic) used.add(pic.src);
    return pic;
  };
  const tiles = s.tags.list.filter((t) => n.has(t.no)).sort((a, b) => n.get(b.no)! - n.get(a.no)!).map((t): MenuTile => ({
    kind: "tag", id: String(t.no), path: t.path, title: t.name, pic: t.pic ?? cover(t.no), logo: !!t.pic, tint: t.pic ? t.bg : "", on: null, note: `${n.get(t.no)} 個檔案`, ...(t.kind === "brand" ? { brand: true as const } : {}),
  }));
  c.mem.keep("depot.menu", { cat: s.cat, tiles } satisfies Kept, KEEP);
  return tiles;
}

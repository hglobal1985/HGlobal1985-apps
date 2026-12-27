/** 會員公開、放了三樣以上的清單：短影音「為你推薦」那四格會放一張。一小時更新一次就夠了，不用每次查。 */
import { awayOf } from "../../kernel/away.ts";
import type { Base } from "../../kernel/base.ts";
import { marks, rows } from "../../kernel/db.ts";
import { coverOf, lessonPic } from "../catalog/index.ts";
import { COUNTED, type Counted, type ItemRow, backdrops, setOf } from "./data.ts";

export type PublicList = { id: string; title: string; path: string; /** 誰的（會員編號）、他的名字。 */ owner: string; name: string; image: string | null };
const HOUR = 3600_000;

export async function publicLists(b: Base): Promise<PublicList[]> {
  const had = b.mem.note<PublicList[]>("lists.public");
  const away = await awayOf(b);
  if (had) return had.filter((x) => !away.has(x.owner));
  const list = (await rows<Counted>(b.db, `${COUNTED} ORDER BY l.updated_at DESC LIMIT 200`)).filter((r) => r.n >= 3).slice(0, 60);
  const [cat, bgs, cards, items] = await Promise.all([
    b.catalog(), backdrops(b), b.roster.cards(list.map((r) => r.member_id)),
    list.length ? rows<ItemRow>(b.db, `SELECT * FROM list_items WHERE kind IN ('course', 'lesson') AND list_id IN (${marks(list.length)}) ORDER BY pos`, ...list.map((r) => r.id)) : [],
  ]);
  const picOf = (r: ItemRow): string | null => {
    const l = r.kind === "lesson" ? cat.lessons.get(r.ref) : null;
    const x = l?.course ?? cat.courses.get(r.ref);
    return x?.status === "published" ? ((l && lessonPic(l)) ?? coverOf(x.art, x.series?.art ?? null))?.src ?? null : null;
  };
  const out = list.flatMap((r): PublicList[] => {
    const who = cards.get(r.member_id);
    // 沒有會員編號就沒有網址，不能放到短影音裡。
    if (!who?.code || away.has(who.id)) return [];
    const inside = items.filter((x) => x.list_id === r.id);
    const set = setOf(r);
    const own = set.mode === "text" ? bgs.find((x) => x.id === set.bg)?.pic.src : undefined;
    return [{ id: r.id, title: r.title, path: `/${who.code}/${r.slug}`, owner: r.member_id, name: who.name, image: own ?? inside.map(picOf).find((x) => x) ?? null }];
  });
  b.mem.keep("lists.public", out, HOUR);
  return out;
}

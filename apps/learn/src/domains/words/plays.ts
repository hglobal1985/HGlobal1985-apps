/** 哪些影片要有關鍵字：短影音會推的那些。同一支影片放在好幾門課只算一支（看播放編號）。 */
import type { Base } from "../../kernel/base.ts";
import { many, st } from "../../kernel/db.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { isReel } from "../reels/index.ts";

/** 一支影片最多試幾次；讀不出來就不再花額度，要人按「重新讀」。 */
export const TRIES = 3;
const kept = new WeakMap<Catalog, Map<string, Lesson>>();
/** 播放編號 → 拿哪一筆教材的標題去讀。 */
export function wordPlays(cat: Catalog): Map<string, Lesson> {
  let had = kept.get(cat);
  if (had) return had;
  had = new Map();
  for (const c of cat.list) {
    if (c.status !== "published" || c.scope === "link_login" || c.scope === "link_guest") continue;
    for (const l of c.lessons) if (l.play && isReel(l) && !had.has(l.play)) had.set(l.play, l);
  }
  kept.set(cat, had);
  return had;
}
/** 還沒讀的、讀了三次都沒讀出來的、看過逐字稿的。目錄或關鍵字變了才重算（兩種都會讓 catalog 的版本往前）。 */
export type ToRead = { todo: string[]; stuck: string[]; tr: number };
export const toRead = (b: Base): Promise<ToRead> =>
  b.snapshot("words-todo", ["catalog"], async () => {
    const [cat, [state]] = await Promise.all([b.catalog(), many<[{ play_id: string; basis: string; locked: number; tries: number }]>(b.db, st(b.db, "SELECT play_id, basis, locked, tries FROM play_word_state"))]);
    const at = new Map(state.map((r) => [r.play_id, r]));
    const out: ToRead = { todo: [], stuck: [], tr: 0 };
    for (const play of wordPlays(cat).keys()) {
      const r = at.get(play);
      if (r?.basis === "tr") out.tr++;
      if (r && (r.basis || r.locked)) continue;
      (r && r.tries >= TRIES ? out.stuck : out.todo).push(play);
    }
    return out;
  });

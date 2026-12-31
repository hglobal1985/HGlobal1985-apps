/** 清單裡的雲端檔案：看不到的、刪掉的不列。 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import type { TileSource } from "../../kernel/tiles.ts";
import type { Tile } from "../../shared.ts";
import { peersOf } from "../chat/people.ts";
import { dayOf, type FileRow, filesOf, thumbOf } from "./rows.ts";
import { eyesOf, lockText } from "./see.ts";

/** 一個檔案的一格。why＝打不開的原因：不給縮圖（圖就是內容）。 */
export async function fileTile(env: Env, r: FileRow, who: string, why = ""): Promise<Tile> {
  const src = why ? null : await thumbOf(env, r);
  return { kind: "file", id: r.id, path: `/f/${r.id}`, title: r.name, sub: who, pic: src ? { src, ...(r.width && r.height ? { ratio: r.width / r.height } : {}) } : null, tint: "", on: dayOf(r), seconds: r.seconds, gate: why ? { see: true, open: false, why: "audience", text: why } : null };
}
/** 找課在原地打開的那一個檔案：打不開的照樣給名稱，寫原因；連列都不能列的當作沒有。 */
export async function fileOne(c: Ctx, id: string): Promise<Tile | null> {
  const [r] = await filesOf(c, [id]);
  if (!r) return null;
  const [eyes, who] = await Promise.all([eyesOf(c, [r]), peersOf(c, [r.owner_id])]);
  return eyes.listed(r) || eyes.can(r, true) ? fileTile(c.env, r, who.get(r.owner_id)!.name, eyes.can(r, true) ? "" : lockText(c, eyes, r)) : null;
}
export const lockerTiles: TileSource = {
  file: async (c, refs) => {
    const list = await filesOf(c, refs.map((r) => r.id));
    const [eyes, who] = await Promise.all([eyesOf(c, list), peersOf(c, [...new Set(list.map((r) => r.owner_id))])]);
    return Promise.all(list.filter((r) => eyes.can(r, true)).map((r) => fileTile(c.env, r, who.get(r.owner_id)!.name)));
  },
};

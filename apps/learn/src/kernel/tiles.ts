/** 一列內容（清單、搜尋、最近看過）：每一區只回答自己的種類，這裡統一去問。 */
import type { Tile, TileKind, TileRef } from "../shared.ts";
import { tileKey } from "../shared.ts";
import type { Ctx } from "./ctx.ts";

export type TileSource = Partial<Record<TileKind, (c: Ctx, refs: TileRef[]) => Promise<Tile[]>>>;

/** 結果用 tileKey（種類:編號）查；沒有的＝已經下架、刪除，或這個人看不到。 */
export async function tilesOf(c: Ctx, refs: readonly TileRef[]): Promise<Map<string, Tile>> {
  const by = new Map<TileKind, TileRef[]>();
  for (const r of refs) by.set(r.kind, [...(by.get(r.kind) ?? []), r]);
  const got = await Promise.all([...by].map(([kind, list]) => c.app.domains.find((d) => d.tiles?.[kind])?.tiles?.[kind]?.(c, list) ?? []));
  return new Map(got.flat().map((t) => [tileKey(t), t]));
}

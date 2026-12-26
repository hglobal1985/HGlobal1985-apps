/** 後台「課程卡的標記和順序」：標記的文字和開關、找課頁兩列大卡的順序。品牌的順序存在品牌上（PUT /studio/brands/order）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { loadSetting, saveSettings } from "../../kernel/setting.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { badCards, type BigTile, type CardsDoc, type CardsTiles, type CardsVer, HEAD_LABEL, type HeadKey, inOrder, SETTINGS, type TileLine } from "../../shared.ts";
import { bandTiles, brandsOf, brandTile, needOf, shown } from "./heads.ts";

type Page = { value: CardsDoc; ver: CardsVer };
const KEYS = ["ribbons", "tiles"] as const;

export async function cardsPage(c: Ctx): Promise<Page> {
  const [ribbons, tiles] = await Promise.all([loadSetting(c, "ribbons"), loadSetting(c, "tiles")]);
  return { value: { ribbons: ribbons.value, tiles: tiles.value }, ver: { ribbons: ribbons.ver, tiles: tiles.ver } };
}
/** PUT /admin/cards { change, ver } */
export async function saveCards(c: Ctx): Promise<Page & { undo: UndoInfo | null }> {
  const b = await c.body<{ change?: Partial<Record<keyof CardsDoc, object>>; ver?: Partial<CardsVer> }>();
  const was = await cardsPage(c);
  const raw = { ribbons: { ...was.value.ribbons, ...b.change?.ribbons }, tiles: { ...was.value.tiles, ...b.change?.tiles } } as CardsDoc;
  const next: CardsDoc = { ribbons: SETTINGS.ribbons.clean(raw.ribbons), tiles: SETTINGS.tiles.clean(raw.tiles) };
  const bad = badCards(next);
  if (bad) return fail(400, "check", bad);
  const edits = KEYS.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(was.value[k])).map((k) => ({ key: k, change: next[k], ver: b.ver?.[k] }));
  if (!edits.length) return { ...was, undo: null };
  const label = edits.length === 2 ? "已改標記和順序" : edits[0]!.key === "ribbons" ? "已改課程卡的標記" : "已改課程卡的順序";
  const [list, undo] = await saveSettings(c, edits, label);
  return { value: next, ver: { ...was.ver, ...Object.fromEntries(edits.map((e, i) => [e.key, list[i]!.ver])) }, undo };
}
const line = ({ id, title, pic, logo, tint, courses }: BigTile): TileLine => ({ id, title, pic, logo, tint, courses });
/** GET /admin/cards/tiles：照會員看到的樣子（沒歸類的、設成不顯示的系列不列）；品牌全部給，courses 是 0 的現在沒有出現在找課頁。 */
export async function cardsTiles(c: Ctx): Promise<CardsTiles> {
  const [cat, n, order, heads] = await Promise.all([c.catalog(), needOf(c), c.settings("tiles"), c.settings("heads")]);
  const list = shown(n.g, cat.list, n.today);
  const band = (key: HeadKey) => inOrder(bandTiles(n, list.filter((x) => x.head === key), false), order.list).map(line);
  const on = brandsOf(n.g, cat.brands.values(), list);
  const brands = [...cat.brands.values()].sort((a, b) => a.pos - b.pos).map((b) => line(brandTile(n, b, on.get(b) ?? [])));
  const name = (key: HeadKey) => heads.list.find((x) => x.key === key)?.title || HEAD_LABEL[key];
  return { names: { courses: name("courses"), amway: name("amway"), brands: name("brands") }, courses: band("courses"), amway: band("amway"), brands };
}

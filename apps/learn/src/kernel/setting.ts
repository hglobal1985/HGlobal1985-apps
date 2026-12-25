/** 後台設定的讀和存：每一頁都用這一份，不要自己寫 settings 表。讀很多次的地方用 c.settings("…")（在記憶體裡）。 */
import { SETTINGS, type SettingKey, type SettingValue } from "../shared.ts";
import { audit } from "./audit.ts";
import type { Ctx } from "./ctx.ts";
import { parse, row, st, write } from "./db.ts";
import { fail } from "./http.ts";
import { type UndoInfo, undoable } from "./undo.ts";
import { bump } from "./versions.ts";

type Row = { value_json: string; ver: number };
export type Setting<K extends SettingKey> = { value: SettingValue<K>; /** 儲存時要一起送回來：不一樣＝有人先改過了。 */ ver: number };
const cleaned = <K extends SettingKey>(key: K, v: unknown) => (SETTINGS[key] as unknown as { clean: (v: unknown) => SettingValue<K> }).clean(v);

/** 設定頁打開時用：直接讀資料庫，一定是最新的。 */
export async function loadSetting<K extends SettingKey>(c: Ctx, key: K): Promise<Setting<K>> {
  const r = await row<Row>(c.db, "SELECT value_json, ver FROM settings WHERE key = ?", key);
  return { value: cleaned(key, parse(r?.value_json, undefined)), ver: r?.ver ?? 0 };
}
/** 存一項設定：整理成合法的值、留下操作紀錄、馬上全站生效、可以復原。change 只要給有改的欄位。 */
export async function saveSetting<K extends SettingKey>(c: Ctx, key: K, change: unknown, ver?: number, label = "已儲存"): Promise<Setting<K> & { undo: UndoInfo }> {
  const had = await loadSetting(c, key);
  if (ver !== undefined && ver !== had.ver) return fail(409, "changed", "有人剛剛改過這一頁，請重新整理後再改一次");
  const mix = (a: unknown, b: unknown): unknown => (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b) ? { ...a, ...b } : b);
  const value = cleaned(key, mix(had.value, change));
  const back = undoable(c, "setting", label, { key, value: had.value });
  await write(c.db, [put(c, key, value), bump(c.db, "settings"), back.stmt, audit(c, "setting", "setting", key, JSON.stringify({ before: had.value }))]);
  return { value, ver: had.ver + 1, undo: back.undo };
}
const put = (c: Ctx, key: string, value: unknown) =>
  st(c.db, "INSERT INTO settings (key, value_json, ver, updated_at, by_id) VALUES (?1, ?2, 1, ?3, ?4) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, ver = settings.ver + 1, updated_at = excluded.updated_at, by_id = excluded.by_id", key, JSON.stringify(value), c.now, c.me.id);
/** 按「復原」：放回改之前的那一份。 */
export async function undoSetting(c: Ctx, d: { key: SettingKey; value: unknown }): Promise<void> {
  await write(c.db, [put(c, d.key, cleaned(d.key, d.value)), bump(c.db, "settings"), audit(c, "setting.undo", "setting", d.key)]);
}

/** 後台設定的讀和存：每一頁都用這一份，不要自己寫 settings 表。讀很多次的地方用 c.settings("…")（在記憶體裡）。 */
import { SETTINGS, type SettingChange, type SettingKey, type SettingValue } from "../shared.ts";
import { audit } from "./audit.ts";
import type { Ctx } from "./ctx.ts";
import { type Stmt, marks, parse, row, rows, st, write } from "./db.ts";
import { fail, newId, notFound } from "./http.ts";
import { type UndoInfo, undoable } from "./undo.ts";
import { bump } from "./versions.ts";

type Row = { value_json: string; ver: number };
export type Setting<K extends SettingKey> = { value: SettingValue<K>; /** 儲存時要一起送回來：不一樣＝有人先改過了。 */ ver: number };
export const cleaned = <K extends SettingKey>(key: K, v: unknown) => (SETTINGS[key] as unknown as { clean: (v: unknown) => SettingValue<K> }).clean(v);
export const isSetting = (k: unknown): k is SettingKey => typeof k === "string" && Object.hasOwn(SETTINGS, k);

/** 設定頁打開時用：直接讀資料庫，一定是最新的。 */
export async function loadSetting<K extends SettingKey>(c: Ctx, key: K): Promise<Setting<K>> {
  const r = await row<Row>(c.db, "SELECT value_json, ver FROM settings WHERE key = ?", key);
  return { value: cleaned(key, parse(r?.value_json, undefined)), ver: r?.ver ?? 0 };
}

export type Edit<K extends SettingKey = SettingKey> = { key: K; /** 只要給有改的欄位。 */ change: unknown; ver?: number };
/**
 * 存一項設定：整理成合法的值、留下操作紀錄、馬上全站生效、可以復原。change 只要給有改的欄位。
 * text＝改了什麼的一句話（修改紀錄用）；不給就用 label。
 */
export async function saveSetting<K extends SettingKey>(c: Ctx, key: K, change: unknown, ver?: number, label = "已儲存", text = label): Promise<Setting<K> & { undo: UndoInfo }> {
  const [list, undo] = await saveSettings(c, [{ key, change, ver }], label, () => text);
  return { ...(list[0] as Setting<K>), undo };
}
/** 一次存好幾項（同一頁的），要嘛全部成功、要嘛全部沒改。textOf 收到改之前和改之後的值，回一句話。 */
export async function saveSettings(c: Ctx, edits: readonly Edit[], label = "已儲存", textOf: (before: unknown[], after: unknown[]) => string = () => label): Promise<[Setting<SettingKey>[], UndoInfo]> {
  const had = await Promise.all(edits.map((e) => loadSetting(c, e.key)));
  edits.forEach((e, i) => (e.ver === undefined || e.ver === had[i]!.ver) || fail(409, "changed", "有人剛剛改過這一頁，請重新整理後再改一次"));
  const mix = (a: unknown, b: unknown): unknown => (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b) ? { ...a, ...b } : b);
  const next = edits.map((e, i) => ({ value: cleaned(e.key, mix(had[i]!.value, e.change)), ver: had[i]!.ver + 1 }));
  const text = textOf(had.map((h) => h.value), next.map((x) => x.value)) || label;
  const back = undoable(c, "setting", label, { list: edits.map((e, i) => ({ key: e.key, value: had[i]!.value })) });
  const id = newId("sl");
  await write(c.db, [
    ...edits.flatMap((e, i) => [first(c, e.key, had[i]!), put(c, e.key, next[i]!.value), logged(c, id, e.key, text, next[i]!.value), audit(c, "setting", "setting", e.key, text)]),
    bump(c.db, "settings"),
    back.stmt,
  ]);
  c.fresh = true;
  return [next as Setting<SettingKey>[], back.undo];
}
const put = (c: Ctx, key: string, value: unknown) =>
  st(c.db, "INSERT INTO settings (key, value_json, ver, updated_at, by_id) VALUES (?1, ?2, 1, ?3, ?4) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, ver = settings.ver + 1, updated_at = excluded.updated_at, by_id = excluded.by_id", key, JSON.stringify(value), c.now, c.me.id);
const logged = (c: Ctx, id: string, key: string, text: string, value: unknown) =>
  st(c.db, "INSERT INTO setting_log (key, at, id, by_id, text, value_json) VALUES (?, ?, ?, ?, ?, ?)", key, c.now, id, c.me.id, text, JSON.stringify(value));
/** 第一次改：把原本的樣子也記下來，之後才回得去。 */
const first = (c: Ctx, key: string, had: { value: unknown }): Stmt =>
  st(c.db, "INSERT INTO setting_log (key, at, id, by_id, text, value_json) SELECT ?1, '', 'first', '', '原本的設定', ?2 WHERE NOT EXISTS (SELECT 1 FROM setting_log WHERE key = ?1)", key, JSON.stringify(had.value));

type Saved = { key: SettingKey; value: unknown };
/** 按「復原」：放回改之前的那一份。 */
export async function undoSetting(c: Ctx, d: Saved | { list: Saved[] }): Promise<void> {
  const list = "list" in d ? d.list : [d];
  const id = newId("sl");
  await write(c.db, [...list.flatMap((x) => [put(c, x.key, cleaned(x.key, x.value)), logged(c, id, x.key, "復原剛剛的修改", cleaned(x.key, x.value)), audit(c, "setting.undo", "setting", x.key)]), bump(c.db, "settings")]);
}

/** 修改紀錄：新的在前面；同一次儲存的幾項合成一筆。 */
export async function settingLog(c: Ctx, keys: readonly SettingKey[], n = 60): Promise<SettingChange[]> {
  const list = await rows<{ id: string; at: string; by_id: string; text: string }>(c.db, `SELECT id, at, by_id, text FROM setting_log WHERE key IN (${marks(keys.length)}) GROUP BY at, id ORDER BY at DESC LIMIT ?`, ...keys, n);
  const cards = await c.roster.cards([...new Set(list.map((r) => r.by_id).filter(Boolean))]);
  return list.map((r, i) => ({ id: r.id, at: r.at, by: cards.get(r.by_id)?.name ?? "", text: r.text, now: i === 0 }));
}
/** 回到某一次修改之後的樣子（那一次一起存的幾項都放回去；那時候還沒有的項目不動）。 */
export async function backToSetting(c: Ctx, keys: readonly SettingKey[], id: string): Promise<UndoInfo> {
  const at = await row<{ at: string }>(c.db, `SELECT at FROM setting_log WHERE key IN (${marks(keys.length)}) AND id = ? LIMIT 1`, ...keys, id);
  if (!at) return notFound("找不到這一次修改");
  const was = await Promise.all(keys.map((k) => row<{ value_json: string }>(c.db, "SELECT value_json FROM setting_log WHERE key = ? AND at <= ? ORDER BY at DESC LIMIT 1", k, at.at)));
  const edits = keys.flatMap((key, i) => (was[i] ? [{ key, change: parse(was[i]!.value_json, undefined) }] : []));
  const [, undo] = await saveSettings(c, edits, "已還原", () => (at.at ? `還原到 ${at.at.slice(0, 16)} 的設定` : "還原到原本的設定"));
  return undo;
}

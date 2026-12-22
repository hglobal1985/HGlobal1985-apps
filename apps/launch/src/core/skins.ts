/** 一鍵更換介面：讀寫目前的選擇（杜杜龍 2026-12-22，規範見 docs/rules/ui-templates.md）。 */
import { cleanSkins, DEFAULT_SKINS, type SkinChoice } from "../contract/skins.ts";
import type { D1Database } from "../d1.ts";

const KEY = "ui_skins";
let memo: { at: number; v: SkinChoice } | null = null;
export async function loadSkins(db: D1Database): Promise<SkinChoice> {
  if (memo && Date.now() - memo.at < 10_000) return memo.v;
  const r = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>().catch(() => null);
  let v = DEFAULT_SKINS;
  try {
    if (r) v = cleanSkins(JSON.parse(r.value));
  } catch {
    v = DEFAULT_SKINS;
  }
  memo = { at: Date.now(), v };
  return v;
}
export async function saveSkins(db: D1Database, raw: unknown): Promise<SkinChoice> {
  const v = cleanSkins(raw);
  await db.prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = excluded.updated_at").bind(KEY, JSON.stringify(v)).run();
  memo = null;
  return v;
}

import type { D1Database } from "../src/d1.ts";
import { loadConfig, saveConfig } from "../src/ui-config.ts";

/** 測試專用：關掉「非寰宇可瀏覽內容」限制（測的是別的規則時用，避免被這道最優先的門擋住） */
export async function gateOff(db: D1Database): Promise<void> {
  const cfg = await loadConfig(db);
  await saveConfig(db, { ...cfg, app: { ...cfg.app, contentGate: { ...cfg.app.contentGate, on: false } } });
}

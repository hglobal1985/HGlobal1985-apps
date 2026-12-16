/**
 * LINE 聊天室下方的選單（圖文選單，杜杜龍 2026-12-16：免費）：三格「綁定」「我的儲存櫃」「小編專區」（2026-12-16 第三格由「使用說明」改成「小編專區」）。
 * 由系統用 Messaging API 自動設定成所有好友的預設選單（不用登入 LINE 後台）；底圖是 apps/mobile/public/line-menu.png（2500×843）。
 * 改了選單內容或底圖就把 MENU_VERSION 換新，下一次排程（每 10 分鐘）會自動重新設定、刪掉舊的。
 * 設定頁「LINE 收回設定」可以看狀態、按「重新設定選單」（排程下一輪就重做）。
 */
import type { D1Database, Env } from "./d1.ts";

export const MENU_VERSION = "2026-12-16b";
const KEY = "line_rich_menu";
const API = "https://api.line.me";
const DATA_API = "https://api-data.line.me";
const SITE = "https://learn.hglobal1985.com";

export type MenuState = { version?: string; id?: string; at?: string; error?: string; force?: boolean };
let fetcher: typeof fetch = (...a) => fetch(...a);
export const setMenuFetch = (f: typeof fetch | null) => void (fetcher = f ?? ((...a) => fetch(...a)));

export async function menuState(db: D1Database): Promise<MenuState> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>().catch(() => null);
  try {
    return row ? (JSON.parse(row.value) as MenuState) : {};
  } catch {
    return {};
  }
}
const saveState = (db: D1Database, s: MenuState) => db.prepare("INSERT INTO ui_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(KEY, JSON.stringify(s)).run();
/** 設定頁按「重新設定選單」：排程下一輪重做。 */
export async function forceMenu(db: D1Database): Promise<void> {
  await saveState(db, { ...(await menuState(db)), force: true, error: "" });
}

export const MENU_DEF = {
  size: { width: 2500, height: 843 },
  selected: true,
  name: `寰宇儲存櫃選單 ${MENU_VERSION}`,
  chatBarText: "選單",
  areas: [
    { bounds: { x: 0, y: 0, width: 833, height: 843 }, action: { type: "message", label: "綁定", text: "綁定" } },
    { bounds: { x: 833, y: 0, width: 834, height: 843 }, action: { type: "uri", label: "我的儲存櫃", uri: `${SITE}/learning?tab=locker&openExternalBrowser=1` } },
    { bounds: { x: 1667, y: 0, width: 833, height: 843 }, action: { type: "message", label: "小編專區", text: "小編專區" } },
  ],
};

/** 還沒設定、版本換了、或被要求重做：建立選單 → 上傳底圖 → 設成所有人的預設 → 刪掉舊的。失敗 6 小時後再試。 */
export async function ensureRichMenu(env: Env, db: D1Database, image: () => Promise<ArrayBuffer | null>): Promise<MenuState> {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return {};
  const st = await menuState(db);
  if (st.version === MENU_VERSION && st.id && !st.force) return st;
  if (st.error && st.at && !st.force && Date.now() - Date.parse(st.at) < 6 * 3600_000) return st;
  const auth = { authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}` };
  const at = new Date().toISOString();
  try {
    const png = await image();
    if (!png?.byteLength) throw Error("找不到選單底圖");
    const res = await fetcher(`${API}/v2/bot/richmenu`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(MENU_DEF), signal: AbortSignal.timeout(10_000) });
    const body = (await res.json().catch(() => null)) as { richMenuId?: string; message?: string } | null;
    if (!res.ok || !body?.richMenuId) throw Error(`建立選單失敗（${res.status} ${body?.message ?? ""}）`);
    const id = body.richMenuId;
    const up = await fetcher(`${DATA_API}/v2/bot/richmenu/${id}/content`, { method: "POST", headers: { ...auth, "content-type": "image/png" }, body: png, signal: AbortSignal.timeout(15_000) });
    if (!up.ok) {
      await fetcher(`${API}/v2/bot/richmenu/${id}`, { method: "DELETE", headers: auth }).catch(() => undefined);
      throw Error(`上傳底圖失敗（${up.status}）`);
    }
    const def = await fetcher(`${API}/v2/bot/user/all/richmenu/${id}`, { method: "POST", headers: auth, signal: AbortSignal.timeout(10_000) });
    if (!def.ok) {
      await fetcher(`${API}/v2/bot/richmenu/${id}`, { method: "DELETE", headers: auth }).catch(() => undefined);
      throw Error(`設成預設選單失敗（${def.status}）`);
    }
    if (st.id && st.id !== id) await fetcher(`${API}/v2/bot/richmenu/${st.id}`, { method: "DELETE", headers: auth }).catch(() => undefined);
    const next: MenuState = { version: MENU_VERSION, id, at };
    await saveState(db, next);
    return next;
  } catch (e) {
    const next: MenuState = { ...st, force: false, at, error: e instanceof Error ? e.message.slice(0, 200) : "設定失敗" };
    await saveState(db, next);
    console.error("line rich menu", next.error);
    return next;
  }
}

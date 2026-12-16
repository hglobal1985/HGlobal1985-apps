/**
 * LINE 聊天室下方的選單（圖文選單，杜杜龍 2026-12-16：免費）。兩張：
 * - 預設選單（還沒綁定的人）：「綁定」「我的儲存櫃」「小編專區」，底圖 apps/mobile/public/line-menu.png。
 * - 已綁定選單（綁定成功、已綁定的人）：第一格換成「容量統計」（傳「容量統計」，回雲端檔案統計），底圖 line-menu-bound.png。
 * 底圖都是 2500×843。系統用 Messaging API 自動設定（不用登入 LINE 後台）：預設選單設給所有好友，
 * 已綁定選單逐人掛上（綁定時立刻掛、排程每 10 分鐘補掛；解除綁定立刻拿掉，回到預設選單）。這些都是設定，不是傳訊息，不花錢。
 * 改了選單內容或底圖就把 MENU_VERSION 換新，下一次排程會自動重新設定、刪掉舊的。設定頁「LINE 選單」可以看狀態、按「重新設定選單」。
 */
import type { D1Database, Env } from "./d1.ts";

export const MENU_VERSION = "2026-12-16c";
const KEY = "line_rich_menu";
const API = "https://api.line.me";
const DATA_API = "https://api-data.line.me";
const SITE = "https://learn.hglobal1985.com";

export type MenuState = { version?: string; id?: string; boundId?: string; /** 換版後舊的已綁定選單：還有人掛著就先留著，全部換好才刪。 */ oldBound?: string[]; at?: string; error?: string; force?: boolean };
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

const LOCKER_AREA = { bounds: { x: 833, y: 0, width: 834, height: 843 }, action: { type: "uri", label: "我的儲存櫃", uri: `${SITE}/learning?tab=locker&openExternalBrowser=1` } };
const EDITOR_AREA = { bounds: { x: 1667, y: 0, width: 833, height: 843 }, action: { type: "message", label: "小編專區", text: "小編專區" } };
/** 預設選單（還沒綁定）。 */
export const MENU_DEF = {
  size: { width: 2500, height: 843 },
  selected: true,
  name: `寰宇儲存櫃選單 ${MENU_VERSION}`,
  chatBarText: "選單",
  areas: [{ bounds: { x: 0, y: 0, width: 833, height: 843 }, action: { type: "message", label: "綁定", text: "綁定" } }, LOCKER_AREA, EDITOR_AREA],
};
/** 已綁定選單：第一格「容量統計」取代「綁定」（杜杜龍 2026-12-16）。 */
export const MENU_BOUND_DEF = {
  ...MENU_DEF,
  name: `寰宇儲存櫃選單（已綁定）${MENU_VERSION}`,
  areas: [{ bounds: { x: 0, y: 0, width: 833, height: 843 }, action: { type: "message", label: "容量統計", text: "容量統計" } }, LOCKER_AREA, EDITOR_AREA],
};
export const MENU_IMAGES = { default: "/line-menu.png", bound: "/line-menu-bound.png" } as const;

const auth = (env: Env) => ({ authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}` });

/** 建一張選單並上傳底圖，回選單編號。失敗會刪掉建到一半的並丟出錯誤。 */
async function createMenu(env: Env, def: unknown, png: ArrayBuffer): Promise<string> {
  const res = await fetcher(`${API}/v2/bot/richmenu`, { method: "POST", headers: { ...auth(env), "content-type": "application/json" }, body: JSON.stringify(def), signal: AbortSignal.timeout(10_000) });
  const body = (await res.json().catch(() => null)) as { richMenuId?: string; message?: string } | null;
  if (!res.ok || !body?.richMenuId) throw Error(`建立選單失敗（${res.status} ${body?.message ?? ""}）`);
  const id = body.richMenuId;
  const up = await fetcher(`${DATA_API}/v2/bot/richmenu/${id}/content`, { method: "POST", headers: { ...auth(env), "content-type": "image/png" }, body: png, signal: AbortSignal.timeout(15_000) });
  if (!up.ok) {
    await dropMenu(env, id);
    throw Error(`上傳底圖失敗（${up.status}）`);
  }
  return id;
}
const dropMenu = (env: Env, id: string) => fetcher(`${API}/v2/bot/richmenu/${id}`, { method: "DELETE", headers: auth(env) }).catch(() => undefined);

/**
 * 還沒設定、版本換了、或被要求重做：建兩張選單 → 預設選單設給所有人 → 刪掉舊的預設選單。失敗 6 小時後再試。
 * 接著補掛已綁定選單（syncBoundMenus）。image(path) 讀底圖。
 */
export async function ensureRichMenu(env: Env, db: D1Database, image: (path: string) => Promise<ArrayBuffer | null>): Promise<MenuState> {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return {};
  let st = await menuState(db);
  const fresh = st.version === MENU_VERSION && st.id && st.boundId && !st.force;
  const waiting = st.error && st.at && !st.force && Date.now() - Date.parse(st.at) < 6 * 3600_000;
  if (!fresh && !waiting) {
    const at = new Date().toISOString();
    try {
      const [png, pngBound] = await Promise.all([image(MENU_IMAGES.default), image(MENU_IMAGES.bound)]);
      if (!png?.byteLength || !pngBound?.byteLength) throw Error("找不到選單底圖");
      const id = await createMenu(env, MENU_DEF, png);
      let boundId: string;
      try {
        boundId = await createMenu(env, MENU_BOUND_DEF, pngBound);
      } catch (e) {
        await dropMenu(env, id);
        throw e;
      }
      const def = await fetcher(`${API}/v2/bot/user/all/richmenu/${id}`, { method: "POST", headers: auth(env), signal: AbortSignal.timeout(10_000) });
      if (!def.ok) {
        await Promise.all([dropMenu(env, id), dropMenu(env, boundId)]);
        throw Error(`設成預設選單失敗（${def.status}）`);
      }
      if (st.id && st.id !== id) await dropMenu(env, st.id);
      const oldBound = [...new Set([...(st.oldBound ?? []), ...(st.boundId && st.boundId !== boundId ? [st.boundId] : [])])];
      st = { version: MENU_VERSION, id, boundId, oldBound, at };
      await saveState(db, st);
    } catch (e) {
      st = { ...st, force: false, at, error: e instanceof Error ? e.message.slice(0, 200) : "設定失敗" };
      await saveState(db, st);
      console.error("line rich menu", st.error);
      return st;
    }
  }
  if (st.boundId && st.version === MENU_VERSION) await syncBoundMenus(env, db, st).catch((e) => console.error("line bound menu", e instanceof Error ? e.message : "error"));
  return st;
}

/** 排程：已綁定、還沒掛上目前「已綁定選單」的人一次最多 500 人掛上；舊版的已綁定選單沒人掛了就刪掉。 */
export async function syncBoundMenus(env: Env, db: D1Database, st: MenuState): Promise<number> {
  if (!st.boundId) return 0;
  const { results } = await db.prepare("SELECT line_user_id FROM line_binds WHERE menu_id <> ? LIMIT 500").bind(st.boundId).all<{ line_user_id: string }>();
  if (results.length) {
    const ids = results.map((r) => r.line_user_id);
    const res = await fetcher(`${API}/v2/bot/richmenu/bulk/link`, { method: "POST", headers: { ...auth(env), "content-type": "application/json" }, body: JSON.stringify({ richMenuId: st.boundId, userIds: ids }), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw Error(`掛上已綁定選單失敗（${res.status}）`);
    await db.batch(ids.map((u) => db.prepare("UPDATE line_binds SET menu_id = ? WHERE line_user_id = ?").bind(st.boundId, u)));
  }
  if (st.oldBound?.length && results.length < 500) {
    for (const old of st.oldBound) await dropMenu(env, old);
    await saveState(db, { ...st, oldBound: [] });
  }
  return results.length;
}

/** 綁定成功：立刻掛上「已綁定選單」（容量統計）。失敗沒關係，排程會補。 */
export async function linkBoundMenu(env: Env, db: D1Database, lineUserId: string): Promise<void> {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return;
  const st = await menuState(db);
  if (!st.boundId) return;
  const res = await fetcher(`${API}/v2/bot/user/${encodeURIComponent(lineUserId)}/richmenu/${st.boundId}`, { method: "POST", headers: auth(env), signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (res?.ok) await db.prepare("UPDATE line_binds SET menu_id = ? WHERE line_user_id = ?").bind(st.boundId, lineUserId).run();
}
/** 解除綁定：拿掉個人選單，回到預設選單（綁定）。 */
export async function unlinkBoundMenu(env: Env, lineUserId: string): Promise<void> {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return;
  await fetcher(`${API}/v2/bot/user/${encodeURIComponent(lineUserId)}/richmenu`, { method: "DELETE", headers: auth(env), signal: AbortSignal.timeout(8000) }).catch(() => undefined);
}

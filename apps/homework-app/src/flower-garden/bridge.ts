/**
 * 花園 3D 頁面（public/flower-garden-3d/，改自作者授權的 Kudos Garden 範本）和 App 之間的訊息（杜杜龍 2026-12-10；可整包移除）。
 * 3D 頁面不碰登入憑證：它要讀寫資料時送 { hgfg: "api", id, method, path, body }，由這裡用 App 的登入身分代打，
 * 只允許 /flower-garden 開頭、只有英數字的網址（避免被拿去打別的 API），回 { hgfg: "res", id, ok, data | error }。
 * 其他訊息：ready（畫好了）、fallback（裝置跑不動 3D：nogl／slow）、seen（看過新花）、changed（送花或刪花後，外框要重讀）。
 * 外框送給 3D 頁面：reload（外框改了資料，3D 要重讀）、plot（打開某人的花圃卡片）。
 */
import { api } from "@/api/client";

export type FrameMsg = { hgfg: string; id?: number; method?: string; path?: string; body?: unknown; reason?: string; memberId?: string };
export type FrameHandle = { send: (m: object) => void };
export type FrameProps = { cid: string; focus?: string; onEvent: (m: FrameMsg) => void };

const SAFE_PATH = /^\/flower-garden(\/[A-Za-z0-9_-]+){0,3}$/;
const METHODS = new Set(["GET", "POST", "DELETE"]);

/** 3D 頁面的 API 請求：檢查後代打，回覆訊息。 */
export async function relay(m: FrameMsg): Promise<{ hgfg: "res"; id: number; ok: boolean; data?: unknown; error?: string }> {
  const id = Number(m.id) || 0;
  const method = String(m.method ?? "GET").toUpperCase();
  const path = String(m.path ?? "");
  if (!METHODS.has(method) || !SAFE_PATH.test(path)) return { hgfg: "res", id, ok: false, error: "不允許的操作" };
  try {
    return { hgfg: "res", id, ok: true, data: await api(method, path, method === "GET" ? undefined : (m.body ?? {})) };
  } catch (e) {
    return { hgfg: "res", id, ok: false, error: (e as Error).message || "連線不穩，請再試一次" };
  }
}

/** 收到的東西是不是 3D 頁面的訊息。 */
export const isFrameMsg = (v: unknown): v is FrameMsg => !!v && typeof v === "object" && typeof (v as FrameMsg).hgfg === "string";

/** 3D 頁面的網址（相對路徑；手機 App 前面要加網站網址）。 */
export const frameSrc = (cid: string, focus?: string) => `/flower-garden-3d/index.html?c=${encodeURIComponent(cid)}${focus ? `&p=${encodeURIComponent(focus)}` : ""}`;

import { Platform } from "react-native";
import { cachedGet, seedCache } from "@/api/client";

/**
 * 儲存櫃秒開（杜杜龍 2026-12-16「每次進入儲存櫃都分兩階段讀取、出現兩次瓢蟲動畫，還要等好幾秒」）：
 * ① 記住這台裝置上次看到的「我的儲存櫃」與最上層內容（只存在這台裝置、只限本人，鍵名含會員代號）；
 *    下次進來先用它畫出來，背景同時抓最新的，有變就無聲換上。
 * ② 本來要等 /locker/mine 回來才知道要抓哪個儲存櫃（第二隻瓢蟲）；現在進來就同時預先抓自己的儲存櫃內容。
 * 只在網頁版用 localStorage（同步讀，第一個畫面就有資料）；手機 App 只做 ②。
 * 不碰登入相關的儲存鍵（登入永久維持規則）。
 */
const KEY = (sub: string) => `hglobal:learn:locker-snap:${sub}`;
const MAX_CHARS = 1_500_000;
const store = () => (Platform.OS === "web" && typeof localStorage !== "undefined" ? localStorage : null);
export const lockerRootPath = (owner: string) => `/locker/view?owner=${encodeURIComponent(owner)}`;

/** 進到儲存櫃第一時間呼叫（要在 useApi 之前）：放上次的資料進快取，並預先抓自己的儲存櫃內容。 */
export function warmLocker(sub: string) {
  try {
    const raw = store()?.getItem(KEY(sub));
    const snap = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (snap)
      for (const [p, d] of Object.entries(snap)) {
        // 上次記的是「資格不符／還不知道資格」就不先拿出來顯示（杜杜龍 2026-12-18：還沒綁定的人一進來先閃出舊的資格表、看不到「加好友」）。
        if (p === "/locker/mine" && (d as { eligible?: unknown } | null)?.eligible !== true) continue;
        seedCache(p, d);
      }
  } catch {
    /* 壞掉的舊資料就不用 */
  }
  cachedGet(lockerRootPath(sub), 10_000).catch(() => undefined);
}

/** 抓到最新的就記下來（只記「我的儲存櫃」與各儲存櫃最上層，資料夾裡面不記）。 */
export function saveLockerSnap(sub: string, path: string, data: unknown) {
  const s = store();
  if (!s || data === undefined) return;
  try {
    const cur = JSON.parse(s.getItem(KEY(sub)) ?? "{}") as Record<string, unknown>;
    // 只留「我的儲存櫃」＋最近 3 個儲存櫃的最上層。
    const keep = Object.keys(cur).filter((k) => k !== path && k.startsWith("/locker/view")).slice(-2);
    const next: Record<string, unknown> = { ...(cur["/locker/mine"] !== undefined ? { "/locker/mine": cur["/locker/mine"] } : {}) };
    for (const k of keep) next[k] = cur[k];
    next[path] = data;
    const json = JSON.stringify(next);
    if (json.length <= MAX_CHARS) s.setItem(KEY(sub), json);
    else if (path === "/locker/mine") s.setItem(KEY(sub), JSON.stringify({ [path]: data }));
  } catch {
    /* 空間不夠就算了，下次照常從伺服器讀 */
  }
}

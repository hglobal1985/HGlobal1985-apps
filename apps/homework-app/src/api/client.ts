/** 呼叫自己的後端（/api/…）。自動帶 Access Token；401 先換發再試一次。 */
import { Platform } from "react-native";
import { accessToken, loginPending, refresh } from "@/central/auth";
import { WEB_ORIGIN } from "@/central/config";

import { networkFailMessage, UPGRADING_MSG } from "../../../../packages/server-shared/src/upgrading";

/** 「網站正在升級中，請3分鐘後再試」：與行動大學同一份文字（杜杜龍 2026-12-07；唯一一份在 packages/server-shared/src/upgrading.ts）。 */
export { UPGRADING_MSG };

export const API_BASE = Platform.OS === "web" ? "" : WEB_ORIGIN;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** 拿不到登入憑證：真的沒登入＝請先登入；有登入只是會員中心這一刻沒有回答＝請稍後再試（不可以叫人重新登入，2026-12-23.1）。 */
const noToken = () => (loginPending() ? new ApiError(503, UPGRADING_MSG) : new ApiError(401, "請先登入"));
/** 照伺服器說的秒數等一下再問（最少 1 秒、最多 5 秒）。 */
const waitFor = (header: string | null) => new Promise((r) => setTimeout(r, Math.min(5000, Math.max(1000, (Number(header) || 0) * 1000))));
/** 重問過還是不完整（會員中心還沒好）：這個時間以前先不再重問。 */
let unsureUntil = 0;

async function send(path: string, init: RequestInit, retry = true): Promise<Response> {
  const token = await accessToken();
  if (!token) throw noToken();
  let res: Response;
  try {
    res = await fetch(API_BASE + "/api" + path, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } });
  } catch {
    throw new ApiError(0, networkFailMessage()); // 裝置離線＝請檢查網路；否則多半是正在部署更新＝網站正在升級中
  }
  if (res.status === 401 && retry) {
    if (await refresh()) return send(path, init, false);
    if (loginPending()) throw noToken();
  }
  // 只有讀取可以自動再問一次；會改資料的請使用者自己再按（可能其實已經存進去了）。
  if (init.method === "GET" && retry) {
    if (res.status === 503) return waitFor(res.headers.get("retry-after")).then(() => send(path, init, false));
    // 會員中心有一項沒回答、內容可能不完整（例如少了管理按鈕）：隔 2 秒再問一次，再問失敗就用手上這份。
    if (res.ok && res.headers.get("x-identity-unsure") && Date.now() > unsureUntil) {
      await waitFor(res.headers.get("x-identity-unsure"));
      const again = await send(path, init, false).catch(() => null);
      if (!again || again.headers.get("x-identity-unsure")) unsureUntil = Date.now() + 30_000;
      return again ?? res;
    }
  }
  if (!res.ok) {
    const e = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error;
    throw new ApiError(res.status, e?.message ?? UPGRADING_MSG);
  }
  return res;
}

/** 呼叫伺服器：api("GET", "/home")、api("POST", "/x", 內容)。參數順序與行動大學相同（共用元件會用到）。 */
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await send(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return (await res.json()) as T;
}

/** 上傳檔案（回報進度 0～1）。網頁用 XMLHttpRequest 才拿得到進度。 */
export async function upload<T>(path: string, data: Blob, onProgress?: (p: number) => void): Promise<T> {
  const token = await accessToken();
  if (!token) throw noToken();
  if (typeof XMLHttpRequest === "undefined" || Platform.OS !== "web") {
    const res = await send(path, { method: "POST", body: data, headers: { "content-type": data.type || "application/octet-stream" } });
    onProgress?.(1);
    return (await res.json()) as T;
  }
  return new Promise<T>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", API_BASE + "/api" + path);
    x.setRequestHeader("authorization", `Bearer ${token}`);
    x.setRequestHeader("content-type", data.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onerror = () => reject(new ApiError(0, "網路不穩，上傳失敗，請再試一次"));
    x.onload = () => {
      let b: unknown = null;
      try {
        b = JSON.parse(x.responseText);
      } catch {
        /* 不是 JSON */
      }
      if (x.status >= 200 && x.status < 300) resolve(b as T);
      else reject(new ApiError(x.status, (b as { error?: { message?: string } } | null)?.error?.message ?? "上傳失敗，請再試一次"));
    };
    x.send(data);
  });
}

/** 相對網址 → 可以直接顯示的網址（共用元件用：看圖程式、縮圖）。 */
export const resolveUrl = (u: string): string => (u.startsWith("/") ? API_BASE + u : u);

/** 共用看圖程式用到的型別（繳作業系統沒有相簿，只需要名稱一致）。 */
export type CoverMediaItem = { id: string; kind: "image" | "video"; url: string; uploader?: string; uploaderAvatar?: string };

/** 打開作業檔案（先拿 10 分鐘有效的下載憑證）。 */
export async function openFile(fileId: string): Promise<void> {
  const { url } = await api<{ url: string }>("POST", `/files/${fileId}/ticket`);
  const full = (Platform.OS === "web" ? "" : WEB_ORIGIN) + url;
  if (Platform.OS === "web") window.open(full, "_blank", "noopener");
  else {
    const { openBrowserAsync } = await import("expo-web-browser");
    await openBrowserAsync(full);
  }
}

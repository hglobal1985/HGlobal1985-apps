/**
 * 乾淨世界影片（杜杜龍 2026-12-23「所有可以新增 youtube 的地方，也都要有新增乾淨世界…系統可以合併一個按鈕嗎？讓他自動判斷網址來源」）：
 * 前後端共用、只看網址不連線的判斷。貼進來的網址是 YouTube 還是乾淨世界，全站都用這一份，不另寫。
 * 規則見 docs/rules/youtube-sync-import.md「乾淨世界」。
 */
const GJ_ID = /^1[0-9A-Za-z]{19,39}$/;
const GJ_HOST = /(^|\.)(ganjingworld|ganjing)\.com$/i;

function partsOf(input: string | null | undefined): { u: URL; parts: string[] } | null {
  const s = (input ?? "").trim();
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return GJ_HOST.test(u.hostname) ? { u, parts: u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p)) } : null;
  } catch {
    return null;
  }
}

/** 是不是乾淨世界的網址（含短網址、頻道頁）。 */
export const isGjUrl = (input: string | null | undefined): boolean => !!partsOf(input);

/** 單一影片的編號：/video/編號、/zh-TW/video/編號、/shorts/編號、/live/編號、/embed/編號（後面可能再接標題）。短網址要問伺服器（core/ganjing.ts）。 */
export function gjIdOf(input: string | null | undefined): string | null {
  const p = partsOf(input)?.parts ?? [];
  const at = p.findIndex((x) => /^(video|shorts|live|embed)$/.test(x));
  return (at >= 0 && p.slice(at + 1).find((x) => GJ_ID.test(x))) || null;
}

/** 播放清單的編號：/playlist/（清單名稱/）編號，或影片網址後面的 ?playlist_id=編號。 */
export function gjPlaylistOf(input: string | null | undefined): string | null {
  const x = partsOf(input);
  if (!x) return null;
  const at = x.parts.indexOf("playlist");
  const id = at >= 0 ? x.parts.slice(at + 1).find((p) => GJ_ID.test(p)) : x.u.searchParams.get("playlist_id");
  return id && GJ_ID.test(id) ? id : null;
}

/** 短網址（「分享 › 複製連結」給的 /s/代碼）的代碼；不是回 null。 */
export function gjShortCode(input: string | null | undefined): string | null {
  const p = partsOf(input)?.parts ?? [];
  const at = p.indexOf("s");
  const code = at === 0 || at === 1 ? p[at + 1] : undefined;
  return code && /^[0-9A-Za-z_-]{4,32}$/.test(code) ? code : null;
}

/** 已經存起來的影片（或清單）編號是不是乾淨世界的：1 開頭、20～40 個英數字。YouTube 是 11 個字、Mux 是 44 個字以上，不會混在一起。 */
export const isGjId = (ref: string | null | undefined): boolean => GJ_ID.test(ref ?? "");

/** 教材真正的影片來源：資料庫記 'mux' 而編號是乾淨世界的＝ganjing（原因見 migrations/0334），其餘照資料庫。 */
export const mediaKind = <T extends string | null | undefined>(type: T, ref: string | null | undefined): T | "ganjing" => (type === "mux" && isGjId(ref) ? "ganjing" : type);
/** 同上的 SQL 條件（l＝含點的別名，例如 "l."；沒有別名給空字串）。 */
export const gjSql = (l: string): string => `(${l}media_type = 'mux' AND ${l}media_ref GLOB '1*' AND length(${l}media_ref) BETWEEN 20 AND 40)`;

export const gjWatchUrl = (id: string): string => `https://www.ganjingworld.com/video/${id}`;
export const gjEmbedUrl = (id: string): string => `https://www.ganjingworld.com/embed/${id}`;
/** 封面圖走我們自己的網址（伺服器轉送），LINE 預覽、短影音都能用；og＝LINE 預覽要的 JPEG。 */
export const gjThumbUrl = (id: string, og = false): string => `/api/v2/gj/${id}.jpg${og ? "?og=1" : ""}`;

/** 貼上的網址查到的影片（GET /video-source）：編輯畫面用來顯示名稱、長度、預覽。hls 是空的＝只能到官方網站看，原因在 note。 */
export type VideoSource = { source: "youtube" | "ganjing"; id: string; url: string; title: string; seconds: number; date: string | null; hls: string | null; note: string | null };

/** 乾淨世界的影片一律不用逐字稿與轉音檔（杜杜龍 2026-12-23：「自動關閉略過」）；說明文字只寫在這裡。 */
export const GJ_NO_TR = "乾淨世界的影片自動略過逐字稿與轉音檔";

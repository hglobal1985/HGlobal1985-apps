import type { OutsideVideo } from "../contract/outside-video.ts";
import { gjIdOf, isGjUrl } from "../contract/ganjing.ts";
import { expandGj, readGjPage } from "./ganjing.ts";
import { fetchYoutubeMeta } from "../youtube.ts";

/**
 * 站外影片來源：乾淨世界（ganjingworld.com；杜杜龍 2026-12-23）。Odysee 已移除（杜杜龍 2026-12-23「Odysee 移除」），不要再加回來。
 * 這個檔案只給「影片來源測試」頁用（routes/source-lab.ts）。乾淨世界已全面使用（杜杜龍 2026-12-23），正式的程式在 core/ganjing.ts。
 * - YouTube：只給測試頁拿來比對（杜杜龍 2026-12-23「增加 youtube 樣本 選項，方便我比對」）。
 * - Google 雲端硬碟（杜杜龍 2026-12-23「增加 google雲端硬碟 影片的選項，方便我比對」）：用官方 Drive API 讀「知道連結的人可檢視」的影片，
 *   瀏覽器不能直接讀 Google 的檔案（Google 擋跨網站），所以由伺服器分段轉送（`GET /source-lab/drive/編號`，網址有簽名、一天後失效）。
 * 只連這三個網站的固定網址，不接受其他網域。
 */
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type OutsideRef = { source: "ganjing"; id: string } | { source: "youtube"; id: string } | { source: "drive"; id: string };

/** 看得懂的網址才回傳；其他（別的網站、頻道頁、首頁）回 null。 */
export function outsideRef(input: string): OutsideRef | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  let parts: string[];
  try {
    parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  } catch {
    return null;
  }
  if (isGjUrl(input)) {
    const id = gjIdOf(input);
    return id ? { source: "ganjing", id } : null;
  }
  if (/^((www|m)\.)?youtube\.com$|^youtu\.be$/i.test(u.hostname)) {
    const id = /^youtu\.be$/i.test(u.hostname) ? parts[0] : parts[0] === "watch" ? u.searchParams.get("v") : /^(shorts|live|embed)$/.test(parts[0] ?? "") ? parts[1] : null;
    return id && /^[\w-]{11}$/.test(id) ? { source: "youtube", id } : null;
  }
  if (/^(drive|docs)\.google\.com$/i.test(u.hostname)) {
    const id = /\/file\/(?:u\/\d+\/)?d\/([\w-]{20,80})/.exec(u.pathname)?.[1] ?? (/^\/(open|uc)$/.test(u.pathname) ? u.searchParams.get("id") : null);
    return id && DRIVE_ID.test(id) ? { source: "drive", id } : null;
  }
  return null;
}

/** 同上，多認得乾淨世界的短網址（「分享 › 複製連結」給的 /s/代碼）；轉到的不是單一影片（頻道、播放清單）一樣回 null。 */
export const findOutsideRef = async (input: string, f?: Fetch): Promise<OutsideRef | null> => outsideRef(input) ?? (isGjUrl(input) ? outsideRef(await expandGj(input, f)) : null);

const DRIVE_ID = /^[\w-]{20,80}$/;
/** 向官方 Drive API 要影片內容（可只要其中一段）。金鑰放標頭，不寫進網址。 */
export const driveMedia = (id: string, key: string, range: string | null, f: Fetch = (i, o) => fetch(i, o)) =>
  f(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { "x-goog-api-key": key, ...(range ? { range } : {}) } });

/** 雲端硬碟：先問檔名、長度、尺寸，同時試讀開頭兩個位元組，確認 Google 肯不肯給（下載太多次會被暫停）。 */
async function drive(id: string, key: string | undefined, f: Fetch): Promise<OutsideVideo | null> {
  const base = { source: "drive" as const, id, poster: `https://drive.google.com/thumbnail?id=${id}&sz=w1000`, hls: null, embed: `https://drive.google.com/file/d/${id}/preview` };
  if (!key) return { ...base, title: "Google 雲端硬碟影片", seconds: null, width: null, height: null, file: null, note: "伺服器還沒設定 Google 雲端硬碟金鑰，先用官方播放器。" };
  const [res, probe] = await Promise.all([
    f(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=name,mimeType,trashed,videoMediaMetadata(width,height,durationMillis)&supportsAllDrives=true`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(8000) }),
    driveMedia(id, key, "bytes=0-1", f).then((r) => (void r.body?.cancel(), r.ok)).catch(() => false),
  ]);
  if (res.status === 404) return null; // 不存在，或沒有開放「知道連結的任何人」
  if (!res.ok) throw new Error("drive");
  const m = (await res.json()) as { name?: string; mimeType?: string; trashed?: boolean; videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string } };
  if (m.trashed || !m.mimeType?.startsWith("video/")) return null;
  const v = m.videoMediaMetadata;
  return {
    ...base,
    title: (m.name ?? "").replace(/\.[A-Za-z0-9]{2,4}$/, "").trim().slice(0, 200) || "Google 雲端硬碟影片",
    seconds: v?.durationMillis ? Math.round(Number(v.durationMillis) / 1000) : null,
    width: v?.width ?? null,
    height: v?.height ?? null,
    file: probe ? `/api/v2/source-lab/drive/${id}` : null,
    note: probe ? null : "Google 現在不讓別的播放器讀這個檔案（同一個檔案短時間被看太多次就會這樣），只能用官方播放器。",
  };
}

/** YouTube：標題與能不能在別的網站播放問公開的 oEmbed，長度問官方 API（沒有金鑰就不顯示長度）。 */
async function youtube(id: string, key: string | undefined, f: Fetch): Promise<OutsideVideo | null> {
  const [res, meta] = await Promise.all([
    f(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(8000) }),
    key ? fetchYoutubeMeta(key, [id], f as typeof fetch) : null,
  ]);
  if (res.status >= 500 || res.status === 429) throw new Error("youtube");
  if (!res.ok) return null; // 私人、已刪除、不開放在別的網站播放
  const title = ((await res.json().catch(() => null)) as { title?: string } | null)?.title ?? meta?.get(id)?.title ?? "";
  return { source: "youtube", id, title: title.trim().slice(0, 200) || "YouTube 影片", seconds: meta?.get(id)?.seconds ?? null, width: null, height: null, poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, hls: null, embed: `https://www.youtube.com/embed/${id}`, note: null };
}

/** 查一支站外影片；找不到回 null；對方網站連不上丟出錯誤。 */
export async function readOutsideVideo(ref: OutsideRef, f: Fetch = (i, o) => fetch(i, o), keys: { youtube?: string; drive?: string } = {}): Promise<OutsideVideo | null> {
  if (ref.source === "youtube") return youtube(ref.id, keys.youtube, f);
  if (ref.source === "drive") return drive(ref.id, keys.drive, f);
  return readGjPage(ref.id, f);
}

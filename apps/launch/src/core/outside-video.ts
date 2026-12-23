import type { OutsideVideo } from "../contract/outside-video.ts";
import type { CaptionCue } from "../contract/transcribe.ts";
import { fetchYoutubeMeta } from "../youtube.ts";

/**
 * 站外影片來源：乾淨世界（ganjingworld.com）與 Odysee（杜杜龍 2026-12-23）。
 * 先只給「影片來源測試」頁用（routes/source-lab.ts），杜杜龍試過決定全面使用後，才接到新增教材、匯入等功能。
 * - 乾淨世界：讀官方嵌入頁（/embed/編號）裡的影片資料，串流允許別的網站播放，聲音另有一條，所以全站播放器可以完整使用。
 * - Odysee：用公開 API 查影片；只有 Odysee 已經轉成通用格式（HLS）的影片，別的網站才播得了。
 *   還沒轉好的原始檔有防盜連（回 401）——**不可以假冒來源或借用下載簽章繞過**，改用官方嵌入播放器。
 * - YouTube：只給測試頁拿來和另外兩種比對（杜杜龍 2026-12-23「增加 youtube 樣本 選項，方便我比對」）。
 * - Google 雲端硬碟（杜杜龍 2026-12-23「增加 google雲端硬碟 影片的選項，方便我比對」）：用官方 Drive API 讀「知道連結的人可檢視」的影片，
 *   瀏覽器不能直接讀 Google 的檔案（Google 擋跨網站），所以由伺服器分段轉送（`GET /source-lab/drive/編號`，網址有簽名、一天後失效）。
 * 只連這四個網站的固定網址，不接受其他網域。
 */
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type OutsideRef = { source: "ganjing"; id: string } | { source: "odysee"; lbry: string } | { source: "youtube"; id: string } | { source: "drive"; id: string };

const GJ_ID = /^1[0-9A-Za-z]{19,39}$/;
const ODY_API = "https://api.na-backend.odysee.com/api/v1/proxy";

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
  if (/(^|\.)(ganjingworld|ganjing)\.com$/i.test(u.hostname)) {
    // /video/編號、/zh-TW/video/編號、/shorts/編號、/live/編號、/embed/編號（後面可能再接標題）
    const at = parts.findIndex((p) => /^(video|shorts|live|embed)$/.test(p));
    const id = at >= 0 ? parts.slice(at + 1).find((p) => GJ_ID.test(p)) : undefined;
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
  if (/(^|\.)odysee\.com$/i.test(u.hostname)) {
    if (parts[0] === "$") {
      if (parts[1] !== "embed" && parts[1] !== "download") return null;
      parts = parts.slice(2);
      const full = parts.find((p) => /^[0-9a-f]{40}$/.test(p));
      if (full) return { source: "odysee", lbry: `lbry://${parts[0] === full ? "x" : parts[0]}#${full}` };
    }
    // @頻道:8/影片:0 或 影片:abc；只有 @頻道＝頻道頁，不是影片
    if (!parts.length || parts.length > 2 || (parts.length === 1 && parts[0]!.startsWith("@"))) return null;
    return { source: "odysee", lbry: `lbry://${parts.map((p) => p.replace(":", "#")).join("/")}` };
  }
  return null;
}

/**
 * 乾淨世界「分享 › 複製連結」給的是短網址（/s/代碼，杜杜龍 2026-12-23 貼了顯示「請貼單一影片的網址」）：問乾淨世界它轉到哪一支影片。
 * 只讀轉址的目的地、不跟著跳；轉到的不是單一影片（例如頻道、播放清單）一樣回 null。
 */
export async function findOutsideRef(input: string, f: Fetch = (i, o) => fetch(i, o)): Promise<OutsideRef | null> {
  const direct = outsideRef(input);
  if (direct) return direct;
  const code = /^(?:https?:\/\/)?(?:www\.)?ganjing(?:world)?\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?s\/([0-9a-z_-]{4,32})\/?(?:[?#]|$)/i.exec(input.trim())?.[1];
  if (!code) return null;
  const res = await f(`https://www.ganjingworld.com/s/${code}`, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; video-embed)" }, signal: AbortSignal.timeout(8000) });
  if (res.status >= 500) throw new Error("ganjing");
  const to = res.headers.get("location");
  return to ? outsideRef(new URL(to, "https://www.ganjingworld.com").toString()) : null;
}

const num = (s: string | undefined): number | null => (s && Number(s) > 0 ? Number(s) : null);
const httpsOnly = (s: string | undefined | null): string | null => (s && /^https:\/\//.test(s) ? s : null);

/** 乾淨世界嵌入頁 → 影片資料。頁面把資料拆成好幾段字串放在程式碼裡，先接回來再找這支影片的欄位。 */
/** 乾淨世界的字幕檔都放在它自己的檔案主機；其他網址一律不讀。 */
export const GJ_VTT = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"?#]+\.vtt$/;
/**
 * 挑字幕（杜杜龍 2026-12-23「乾淨世界的自動字幕能否套用行動大學的字幕格式」）：正體中文 → 簡體中文（之後轉繁體）→ 影片原本的語言；同一種語言先用人工上傳的，再用自動產生的。
 */
export function pickCaptions(meta: string, main: string | undefined): { label: string; url: string } | null {
  const rank = (lang: string, auto: boolean) => (/^zh-(TW|HK|Hant)/i.test(lang) ? 0 : /^zh/i.test(lang) ? 2 : 9) + (auto ? 1 : 0);
  const best = [...meta.matchAll(/"([a-z]{2}(?:-[A-Za-z]{2,4})?)(_auto)?":\{"id":\d+,"name":"([^"]*)"[^{}]*?"caption_url":"([^"\s]+)"/g)]
    .filter((m) => GJ_VTT.test(m[4]!))
    .map((m) => ({ label: m[3]!.trim() || m[1]!, url: m[4]!, r: rank(m[1]!, !!m[2]) }))
    .sort((a, b) => a.r - b.r)[0];
  if (best && best.r < 9) return { label: best.label, url: best.url };
  return main && GJ_VTT.test(main) ? { label: "影片原本的語言", url: main } : null;
}
/** 字幕檔（WebVTT）→ 行動大學播放器的一句一句字幕；斷句照對方檔案的時間，不重切。上一句還沒結束下一句就開始時，提早收掉上一句。 */
export function parseVtt(vtt: string): CaptionCue[] {
  const sec = (h: string | undefined, m: string, s: string) => Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s);
  const cues: CaptionCue[] = [];
  for (const block of vtt.replace(/\r/g, "").split(/\n{2,}/)) {
    const m = /(?:(\d+):)?(\d{1,2}):(\d{1,2}\.\d+)\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{1,2}\.\d+)[^\n]*\n([\s\S]+)/.exec(block);
    if (!m) continue;
    const t = m[7]!.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    const s = sec(m[1], m[2]!, m[3]!);
    const e = sec(m[4], m[5]!, m[6]!);
    if (t && e > s) cues.push({ s, e, t });
  }
  cues.sort((a, b) => a.s - b.s);
  return cues.map((c, i) => ({ ...c, e: Math.min(c.e, Math.max(cues[i + 1]?.s ?? c.e, c.s + 0.3)) }));
}

export function parseGanjing(html: string, id: string): OutsideVideo | null {
  let t = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      t += JSON.parse(m[1]!) as string;
    } catch {
      /* 這一段格式不對就略過 */
    }
  }
  const at = t.indexOf(`"id":"${id}"`);
  if (at < 0) return null;
  const after = t.slice(at, at + 20_000);
  const before = t.slice(Math.max(0, at - 6000), at);
  const text = (k: string) => {
    for (const m of after.matchAll(new RegExp(`"${k}":("(?:[^"\\\\]|\\\\.)+")`, "g"))) return JSON.parse(m[1]!) as string;
    return undefined;
  };
  const size = [...before.matchAll(/"extra":\{([^{}]*)\}/g)].at(-1)?.[1] ?? "";
  const stream = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"]+\.m3u8$/.exec(text("video_url") ?? "")?.[0] ?? null;
  const locked = /"no_access_right":true/.test(after) || !![...before.matchAll(/"encrypt_method":"([^"]*)"/g)].at(-1)?.[1];
  return {
    source: "ganjing",
    id,
    title: (text("title") ?? "").trim().slice(0, 200) || "乾淨世界影片",
    seconds: num(/"duration":([\d.]+)/.exec(after)?.[1]),
    width: num(/"width":(\d+)/.exec(size)?.[1]),
    height: num(/"height":(\d+)/.exec(size)?.[1]),
    poster: httpsOnly(text("poster_url")),
    hls: locked ? null : stream,
    captions: locked ? null : pickCaptions(after, [...before.matchAll(/"caption_url":"([^"]*)"/g)].at(-1)?.[1]),
    embed: `https://www.ganjingworld.com/embed/${id}`,
    note: locked ? "這支影片在乾淨世界設了觀看限制，只能用官方播放器。" : stream ? null : "乾淨世界還沒有提供這支影片的串流（可能剛上傳還在處理，或正在直播），先用官方播放器。",
  };
}

type Claim = { claim_id?: string; name?: string; canonical_url?: string; error?: unknown; value?: { title?: string; thumbnail?: { url?: string }; video?: { duration?: number; width?: number; height?: number }; source?: { sd_hash?: string; media_type?: string } } };

async function odysee(lbry: string, f: Fetch): Promise<OutsideVideo | null> {
  const res = await f(`${ODY_API}?m=resolve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "resolve", params: { urls: [lbry] } }), signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error("odysee");
  const c = Object.values(((await res.json()) as { result?: Record<string, Claim> }).result ?? {})[0];
  const sd = c?.value?.source?.sd_hash ?? "";
  if (!c?.claim_id || c.error || !/^[0-9a-f]{40}$/.test(c.claim_id) || !/^[0-9a-f]{12,}$/.test(sd)) return null;
  if (!/^video\//.test(c.value?.source?.media_type ?? "")) return null;
  // Odysee 轉好通用格式後固定放在這個網址；還沒轉好回 404，有觀看限制回 401／402／403。
  const hls = `https://player.odycdn.com/v6/streams/${c.claim_id}/${sd.slice(0, 6)}/master.m3u8`;
  const probe = await f(hls, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  const ok = !!probe?.ok && (await probe.text()).startsWith("#EXTM3U");
  const v = c.value?.video;
  return {
    source: "odysee",
    id: c.claim_id,
    title: (c.value?.title ?? "").trim().slice(0, 200) || "Odysee 影片",
    seconds: v?.duration && v.duration > 0 ? v.duration : null,
    width: v?.width || null,
    height: v?.height || null,
    poster: httpsOnly(c.value?.thumbnail?.url),
    hls: ok ? hls : null,
    // 嵌入網址一定要帶完整的「頻道／影片」路徑，只給編號會顯示「Content unavailable」。
    embed: `https://odysee.com/$/embed/${(c.canonical_url ?? `lbry://${c.name ?? "x"}#${c.claim_id}`).replace("lbry://", "").split("/").map((p) => encodeURIComponent(p.replace("#", ":")).replace(/%40/g, "@").replace(/%3A/g, ":")).join("/")}`,
    note: ok ? null : probe && [401, 402, 403].includes(probe.status) ? "Odysee 不開放在別的網站直接播這支影片的串流，只能用官方播放器。" : "Odysee 還沒把這支影片轉成通用格式（要不要轉由 Odysee 決定），行動大學播放器播不了，只能用官方播放器。",
  };
}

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
  if (ref.source === "odysee") return odysee(ref.lbry, f);
  const res = await f(`https://www.ganjingworld.com/embed/${ref.id}`, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; video-embed)" }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("ganjing");
  return parseGanjing(await res.text(), ref.id);
}

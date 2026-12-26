/**
 * 乾淨世界影片：讀它網站自己用的公開資料（不用登入、沒有金鑰）。整批查一次最多 10 支；設成「不公開」的整批查不到，改讀官方嵌入頁。
 * 這些網址對方沒有寫成正式文件，哪天改了，查過的影片仍照 media 表裡記的資料播放。只認它的檔案主機（cloudokyo.cloud）。
 */
import { isGanjingId, twDay } from "../../shared.ts";
import type { CaptionCue } from "./cues.ts";
import { net } from "../../kernel/net.ts";
import type { Found } from "./videos.ts";

const UA = { "user-agent": "Mozilla/5.0 (compatible; video-embed)" };
const GW = "https://gw.ganjingworld.com/v1.1";
const FILE_HOST = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"?#]+$/;
const VTT = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"?#]+\.vtt$/;
export const GJ_LOCKED = "這支影片在乾淨世界設了觀看限制，不能在這裡播放";
export const GJ_WAIT = "乾淨世界還在處理這支影片（或正在直播），晚一點再試";
export const GJ_GONE = "乾淨世界找不到這支影片（可能已刪除或設為私人）";

const num = (v: unknown): number => (Number(v) > 0 ? Number(v) : 0);
const file = (v: unknown, end = ""): string | null => (typeof v === "string" && FILE_HOST.test(v) && v.endsWith(end) ? v : null);
const found = (id: string, x: { title: string; seconds: number; width: number; height: number; at: number; hls: string | null; poster: string | null; why: string | null }): Found => ({
  id: `gj:${id}`, type: "gj", ref: id, title: x.title.replace(/\s+/g, " ").trim().slice(0, 200) || "乾淨世界影片", seconds: Math.round(x.seconds), ratio: x.width && x.height ? x.width / x.height : null, on: x.at ? twDay(x.at) : null, hls: x.hls, poster: x.poster, dead: x.hls ? null : x.why,
});
const getJson = async (url: string): Promise<Record<string, unknown> | null> => {
  const res = await net.fetch(url, { headers: { ...UA, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  return res.ok ? ((await res.json()) as { data?: Record<string, unknown> }).data ?? null : null;
};
export function gjFromApi(v: Record<string, unknown>): Found | null {
  if (!isGanjingId(v.id as string)) return null;
  const size = (v.extra ?? {}) as { width?: unknown; height?: unknown };
  const locked = v.no_access_right === true || !!v.encrypt_method;
  const hls = locked || (v.mode && v.mode !== "ready") ? null : file(v.video_url, ".m3u8");
  return found(v.id as string, { title: String(v.title ?? ""), seconds: num(v.duration), width: num(size.width), height: num(size.height), at: num(v.time_scheduled) || num(v.created_at), hls, poster: file(v.poster_url) ?? file(v.image_auto_url), why: locked ? GJ_LOCKED : GJ_WAIT });
}

/** 嵌入頁把資料拆成好幾段字串放在程式碼裡：先接回來，再找這支影片的欄位。 */
export function parseGjPage(html: string, id: string): { found: Found; captions: string | null } | null {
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
    const m = new RegExp(`"${k}":("(?:[^"\\\\]|\\\\.)+")`).exec(after);
    return m ? (JSON.parse(m[1]!) as string) : "";
  };
  const size = [...before.matchAll(/"extra":\{([^{}]*)\}/g)].at(-1)?.[1] ?? "";
  const locked = /"no_access_right":true/.test(after) || !![...before.matchAll(/"encrypt_method":"([^"]*)"/g)].at(-1)?.[1];
  const v = found(id, {
    title: text("title"), seconds: num(/"duration":([\d.]+)/.exec(after)?.[1]), width: num(/"width":(\d+)/.exec(size)?.[1]), height: num(/"height":(\d+)/.exec(size)?.[1]),
    at: num([...before.matchAll(/"created_at":(\d{13})/g)].at(-1)?.[1]), hls: locked ? null : file(text("video_url"), ".m3u8"), poster: file(text("poster_url")) ?? file(text("image_auto_url")), why: locked ? GJ_LOCKED : GJ_WAIT,
  });
  return { found: v, captions: locked ? null : pickCaptions(after, [...before.matchAll(/"caption_url":"([^"]*)"/g)].at(-1)?.[1]) };
}
/** 挑字幕：正體中文 → 其他中文（之後轉繁體）→ 影片原本的語言；同一種語言先用人工上傳的。 */
function pickCaptions(meta: string, main: string | undefined): string | null {
  const rank = (lang: string, auto: boolean) => (/^zh-(TW|HK|Hant)/i.test(lang) ? 0 : /^zh/i.test(lang) ? 2 : 9) + (auto ? 1 : 0);
  const best = [...meta.matchAll(/"([a-z]{2}(?:-[A-Za-z]{2,4})?)(_auto)?":\{"id":\d+,"name":"[^"]*"[^{}]*?"caption_url":"([^"\s]+)"/g)]
    .filter((m) => VTT.test(m[3]!))
    .map((m) => ({ url: m[3]!, r: rank(m[1]!, !!m[2]) }))
    .sort((a, b) => a.r - b.r)[0];
  return best && best.r < 9 ? best.url : main && VTT.test(main) ? main : null;
}
/** 官方嵌入頁；沒有這支回 null，連不上丟錯誤。 */
export async function gjPage(id: string): Promise<{ found: Found; captions: string | null } | null> {
  const res = await net.fetch(`https://www.ganjingworld.com/embed/${id}`, { headers: { accept: "text/html", ...UA }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("乾淨世界連不上");
  return parseGjPage(await res.text(), id);
}
/** 一批影片的資料：null＝確定沒有這支；沒有在結果裡＝這次沒問到（不可以當成影片壞了）。 */
export async function gjFind(ids: readonly string[]): Promise<Map<string, Found | null>> {
  const out = new Map<string, Found | null>();
  const list = [...new Set(ids)].filter(isGanjingId);
  const ten = async (part: string[]): Promise<void> => {
    const data = await getJson(`${GW}/content/query?ids=${part.join(",")}&query=basic,full&lang=zh-TW`).catch(() => null);
    for (const x of Array.isArray(data?.list) ? (data.list as Record<string, unknown>[]) : []) {
      const f = gjFromApi(x);
      if (f) out.set(f.ref, f);
    }
    await Promise.all(
      part.filter((id) => !out.has(id)).map(async (id) => {
        const p = await gjPage(id).catch(() => undefined);
        if (p !== undefined) out.set(id, p?.found ?? null);
      }),
    );
  };
  // 一次問 10 支、同時 5 組：整份清單（最多 300 支）也只要幾秒。
  const tens = Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
  for (let i = 0; i < tens.length; i += 5) await Promise.all(tens.slice(i, i + 5).map(ten));
  return out;
}
/** 短網址（/s/代碼）轉到哪裡；只讀轉址的目的地，不跟著跳。 */
export async function gjExpand(code: string): Promise<string | null> {
  const res = await net.fetch(`https://www.ganjingworld.com/s/${code}`, { redirect: "manual", headers: UA, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const to = res?.headers.get("location");
  return to ? new URL(to, "https://www.ganjingworld.com").toString() : null;
}
/** 播放清單的影片（照清單順序，最多 300 支）。 */
export async function gjPlaylist(id: string): Promise<{ name: string; ids: string[] } | null> {
  const d = await getJson(`${GW}/playlist/detail?id=${encodeURIComponent(id)}&asc=true&content_type=v1&sort_by=user&start_key=`).catch(() => null);
  if (!d) return null;
  const lists = (d.data ?? {}) as Record<string, unknown>;
  const ids = [...new Set(["v1", "Video", "Shorts"].flatMap((k) => (Array.isArray(lists[k]) ? (lists[k] as unknown[]) : [])).filter((x): x is string => typeof x === "string" && isGanjingId(x)))].slice(0, 300);
  return { name: String(d.name ?? "").trim(), ids };
}

/** 字幕檔（WebVTT）→ 一句一句；斷句照對方檔案的時間，不重切。上一句還沒結束下一句就開始時，提早收掉上一句。 */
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
/** 讀字幕檔原文；不是它的檔案主機、讀不到回 null。 */
export async function gjCaptionFile(url: string): Promise<string | null> {
  if (!VTT.test(url)) return null;
  const res = await net.fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  return res?.ok ? (await res.text()).slice(0, 2_000_000) : null;
}

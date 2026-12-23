/**
 * 乾淨世界影片（杜杜龍 2026-12-23：新增 YouTube 的地方都可以貼乾淨世界，系統自動判斷來源）。規則見 docs/rules/youtube-sync-import.md「乾淨世界」。
 * - 讀乾淨世界網站自己用的公開資料（不用登入、沒有金鑰）：整批查影片（一次最多 10 支）、播放清單、短網址轉到哪裡；整批查不到時改讀官方嵌入頁。
 *   這些網址對方沒有寫成正式文件，哪天改了，已經查過的影片仍照 gj_videos 記下來的資料播放。
 * - 存進教材時 media_type 記 'mux'、media_ref 記乾淨世界的影片編號（原因見 migrations/0334），一律用 contract/ganjing.ts 的 mediaKind()（SQL 用 gjSql）分辨。
 * - 只連乾淨世界固定的網址，串流、字幕、封面只認它的檔案主機（cloudokyo.cloud）。
 */
import type { D1Database } from "../d1.ts";
import { gjEmbedUrl, gjIdOf, gjPlaylistOf, gjShortCode, isGjId, isGjUrl } from "../contract/ganjing.ts";
import type { OutsideVideo } from "../contract/outside-video.ts";
import type { CaptionCue } from "../contract/transcribe.ts";
import { taipeiDay } from "../youtube.ts";
import { fail } from "./base.ts";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const realFetch: Fetch = (i, o) => fetch(i, o);
let gjFetch = realFetch;
/** 測試用：換掉連線。 */
export const setGjFetch = (f: Fetch | null) => void (gjFetch = f ?? realFetch);

const UA = { "user-agent": "Mozilla/5.0 (compatible; video-embed)" };
const GW = "https://gw.ganjingworld.com/v1.1";
const DAY = 86_400_000;
const FILE_HOST = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"?#]+$/;
/** 乾淨世界的字幕檔都放在它自己的檔案主機；其他網址一律不讀。 */
export const GJ_VTT = /^https:\/\/[a-z0-9-]+\.cloudokyo\.cloud\/[^\s"?#]+\.vtt$/;
const NOTE_LOCKED = "這支影片在乾淨世界設了觀看限制，只能用官方播放器。";
const NOTE_WAIT = "乾淨世界還沒有提供這支影片的串流（可能剛上傳還在處理，或正在直播），先用官方播放器。";
const NOTE_GONE = "乾淨世界找不到這支影片（可能已刪除或設為私人）。";

/** hls 是 null＝不能在行動大學播，原因在 note。 */
export type GjVideo = { id: string; title: string; seconds: number; width: number; height: number; day: string | null; hls: string | null; poster: string | null; note: string | null };
type Row = { id: string; title: string; seconds: number; width: number; height: number; day: string | null; hls: string; poster: string; note: string; checked_at: string };
const toVideo = (r: Row): GjVideo => ({ id: r.id, title: r.title, seconds: r.seconds, width: r.width, height: r.height, day: r.day, hls: r.hls || null, poster: r.poster || null, note: r.note || null });
const num = (v: unknown): number => (Number(v) > 0 ? Number(v) : 0);
const file = (v: unknown, end = ""): string | null => (typeof v === "string" && FILE_HOST.test(v) && v.endsWith(end) ? v : null);

/** 整批查詢的一筆 → 我們要的欄位。 */
export function gjFromApi(v: Record<string, unknown>): GjVideo | null {
  if (!isGjId(v.id as string)) return null;
  const size = (v.extra ?? {}) as { width?: unknown; height?: unknown };
  const locked = v.no_access_right === true || !!v.encrypt_method;
  const hls = locked || (v.mode && v.mode !== "ready") ? null : file(v.video_url, ".m3u8");
  const at = num(v.time_scheduled) || num(v.created_at);
  return {
    id: v.id as string,
    title: String(v.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "乾淨世界影片",
    seconds: num(v.duration),
    width: num(size.width),
    height: num(size.height),
    day: at ? taipeiDay(new Date(at).toISOString()) : null,
    hls,
    poster: file(v.poster_url) ?? file(v.image_auto_url),
    note: hls ? null : locked ? NOTE_LOCKED : NOTE_WAIT,
  };
}

const readJson = async (url: string): Promise<Record<string, unknown> | null> => {
  const res = await gjFetch(url, { headers: { ...UA, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  return res.ok ? ((await res.json()) as { data?: Record<string, unknown> }).data ?? null : null;
};

/** 官方嵌入頁（整批查詢沒有的影片用；找不到這支回 null，連不上丟錯誤）。 */
export async function readGjPage(id: string, f: Fetch = gjFetch): Promise<OutsideVideo | null> {
  const res = await f(`https://www.ganjingworld.com/embed/${id}`, { headers: { accept: "text/html", ...UA }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("ganjing");
  return parseGanjing(await res.text(), id);
}

/** 一批（最多 10 支）：整批查詢沒回的再個別讀嵌入頁（設成「不公開」的影片整批查詢一律不回，只有嵌入頁有，2026-12-23 杜杜龍的「營之有道」清單）；兩邊都說沒有＝已刪除，連不上＝這次不算（不動已記下的資料）。 */
async function readBatch(ids: string[]): Promise<GjVideo[]> {
  const data = await readJson(`${GW}/content/query?ids=${ids.join(",")}&query=basic,full&lang=zh-TW`).catch(() => null);
  const got = (Array.isArray(data?.list) ? (data.list as Record<string, unknown>[]) : []).map(gjFromApi).filter((x): x is GjVideo => !!x);
  const have = new Set(got.map((x) => x.id));
  const rest = await Promise.all(
    ids.filter((id) => !have.has(id)).map(async (id): Promise<GjVideo | null> => {
      const p = await readGjPage(id).catch(() => undefined);
      if (p === undefined) return null;
      if (!p) return { id, title: "", seconds: 0, width: 0, height: 0, day: null, hls: null, poster: null, note: NOTE_GONE };
      return { id, title: p.title, seconds: num(p.seconds), width: num(p.width), height: num(p.height), day: p.day ?? null, hls: p.hls, poster: file(p.poster), note: p.note ?? null };
    }),
  );
  return [...got, ...rest.filter((x): x is GjVideo => !!x)];
}

/**
 * 影片資料：查過的直接用（maxAgeMs 內），沒查過或太舊的向乾淨世界整批查並記下來；查不到就用舊的。maxAgeMs＝Infinity 只補沒查過的。
 */
export async function loadGj(db: D1Database, ids: string[], maxAgeMs = DAY): Promise<Map<string, GjVideo>> {
  const want = [...new Set(ids.filter(isGjId))];
  const out = new Map<string, GjVideo>();
  const fresh = new Set<string>();
  for (let i = 0; i < want.length; i += 90) {
    const part = want.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT id, title, seconds, width, height, day, hls, poster, note, checked_at FROM gj_videos WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<Row>();
    for (const r of results) {
      out.set(r.id, toVideo(r));
      if (Date.now() - Date.parse(r.checked_at) <= maxAgeMs) fresh.add(r.id);
    }
  }
  const ask = want.filter((id) => !fresh.has(id));
  const chunks = Array.from({ length: Math.ceil(ask.length / 10) }, (_, i) => ask.slice(i * 10, i * 10 + 10));
  const now = new Date().toISOString();
  for (let i = 0; i < chunks.length; i += 2) { // 不公開的影片要一支一支讀，同時最多 20 個連線
    const got = (await Promise.all(chunks.slice(i, i + 2).map(readBatch))).flat();
    if (!got.length) continue;
    // 已刪除的影片保留原本記的標題與長度，只把串流拿掉；字幕「沒有」的那種跟著重查（對方的自動字幕可能晚一點才產生）。
    await db.batch(
      got.map((v) =>
        db
          .prepare(
            `INSERT INTO gj_videos (id, title, seconds, width, height, day, hls, poster, note, checked_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(id) DO UPDATE SET title = COALESCE(NULLIF(?2, ''), title), seconds = COALESCE(NULLIF(?3, 0), seconds), width = COALESCE(NULLIF(?4, 0), width), height = COALESCE(NULLIF(?5, 0), height),
               day = COALESCE(?6, day), hls = ?7, poster = COALESCE(NULLIF(?8, ''), poster), note = ?9, checked_at = ?10, cues = CASE WHEN cues = '[]' THEN '' ELSE cues END`,
          )
          .bind(v.id, v.title, v.seconds, v.width, v.height, v.day, v.hls ?? "", v.poster ?? "", v.note ?? "", now),
      ),
    );
    for (const v of got) {
      const old = out.get(v.id);
      out.set(v.id, old && v.note === NOTE_GONE ? { ...old, hls: null, note: v.note } : v);
    }
  }
  return out;
}

/** 排程：教材與雲端頻道用到的乾淨世界影片，資料超過 3 天的重問一次（標題、串流、是否被刪除），一輪最多 20 支。 */
export async function refreshGj(db: D1Database, limit = 20): Promise<number> {
  const { results } = await db.prepare("SELECT id FROM gj_videos WHERE checked_at < ? ORDER BY checked_at LIMIT ?").bind(new Date(Date.now() - 3 * DAY).toISOString(), limit).all<{ id: string }>();
  if (results.length) await loadGj(db, results.map((r) => r.id));
  return results.length;
}

/** 短網址（/s/代碼）→ 真正的影片或播放清單網址；不是短網址原樣回傳。只讀轉址的目的地、不跟著跳。連不上丟錯誤。 */
export async function expandGj(input: string, f: Fetch = gjFetch): Promise<string> {
  const code = gjShortCode(input);
  if (!code || gjIdOf(input) || gjPlaylistOf(input)) return input;
  const res = await f(`https://www.ganjingworld.com/s/${code}`, { redirect: "manual", headers: UA, signal: AbortSignal.timeout(8000) });
  if (res.status >= 500) throw new Error("ganjing");
  const to = res.headers.get("location");
  return to ? new URL(to, "https://www.ganjingworld.com").toString() : input;
}

/** 貼上的網址（或影片編號）是乾淨世界的單一影片就回傳它的資料；不是乾淨世界、或不是單一影片（頻道、清單）回 null；連不上丟錯誤。 */
export async function gjOfUrl(db: D1Database, input: string): Promise<GjVideo | null> {
  if (!isGjUrl(input) && !isGjId(input)) return null;
  const id = isGjId(input) ? input : gjIdOf(await expandGj(input));
  if (!id) return null;
  const v = (await loadGj(db, [id])).get(id);
  if (!v) throw new Error("ganjing");
  return v;
}

/** 存教材用：不是乾淨世界的單一影片回 null；不能在行動大學播的（觀看限制、還在處理）直接說明原因、不存成播不出來的教材。 */
export async function gjForSave(db: D1Database, input: string): Promise<(GjVideo & { hls: string }) | null> {
  const v = await gjOfUrl(db, input).catch(() => fail(502, "ganjing_down", "乾淨世界現在連不上，請稍後再試"));
  if (!v) return null;
  return v.hls ? { ...v, hls: v.hls } : fail(400, "ganjing_official_only", v.note ?? "這支影片現在不能播放");
}

/** 影片長度（分鐘，無條件進位；有設定起訖就算那一段）。 */
export const gjMinutes = (v: GjVideo, start: number | null = null, end: number | null = null): number => {
  const len = (end ?? v.seconds) - (start ?? 0);
  return len > 0 ? Math.max(1, Math.ceil(len / 60)) : 0;
};

/** 播放清單的所有影片（照清單順序；對方一次給全部編號）。找不到回 null。 */
export async function readGjPlaylist(db: D1Database, id: string): Promise<{ name: string; total: number; videos: GjVideo[] } | null> {
  const d = await readJson(`${GW}/playlist/detail?id=${encodeURIComponent(id)}&asc=true&content_type=v1&sort_by=user&start_key=`);
  if (!d) return null;
  const lists = (d.data ?? {}) as Record<string, unknown>;
  const ids = [...new Set(["v1", "Video", "Shorts"].flatMap((k) => (Array.isArray(lists[k]) ? (lists[k] as unknown[]) : [])).filter((x): x is string => typeof x === "string" && isGjId(x)))].slice(0, 300);
  const got = await loadGj(db, ids);
  return { name: String(d.name ?? "").trim(), total: Math.max(ids.length, num((d.stats as { contents?: unknown } | undefined)?.contents)), videos: ids.map((x) => got.get(x)).filter((x): x is GjVideo => !!x && x.note !== NOTE_GONE) };
}

/** 雲端頻道的連結預覽：封面（JPEG）、站內嵌入播放器、長度；不是乾淨世界的單一影片回 null。 */
export async function gjPreview(db: D1Database, url: string): Promise<{ title: string; image: string | null; embedUrl: string; seconds: number } | null> {
  const v = await gjOfUrl(db, url).catch(() => null);
  return v && { title: v.title, image: v.poster && `${v.poster.slice(0, v.poster.lastIndexOf("/"))}/672.jpg`, embedUrl: gjEmbedUrl(v.id), seconds: Math.round(v.seconds) };
}

/** 封面圖：對方的圖有固定幾種寬度，拿 672 寬的；og＝LINE 預覽要 JPEG。沒有記錄這支影片、抓不到回 null。 */
export async function gjPoster(db: D1Database, id: string, og: boolean): Promise<Response | null> {
  const poster = file((await db.prepare("SELECT poster FROM gj_videos WHERE id = ?").bind(id).first<{ poster: string }>())?.poster);
  if (!poster) return null;
  const base = poster.slice(0, poster.lastIndexOf("/"));
  for (const u of [`${base}/672.${og ? "jpg" : "webp"}`, poster]) {
    const res = await gjFetch(u, { signal: AbortSignal.timeout(8000), cf: { cacheEverything: true, cacheTtl: 604_800 } } as RequestInit).catch(() => null);
    const bytes = res?.ok ? await res.arrayBuffer() : null;
    if (bytes && bytes.byteLength > 200) return new Response(bytes, { headers: { "content-type": u.endsWith(".jpg") ? "image/jpeg" : "image/webp", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
  }
  return null;
}

// ---------- 字幕 ----------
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
/** 讀一個字幕檔，轉成繁體、套用詞庫的錯字修正；讀不到回 null。 */
export async function readGjCaptions(db: D1Database, url: string): Promise<CaptionCue[] | null> {
  if (!GJ_VTT.test(url)) return null;
  const [{ toTraditional }, { glossaryFixer }] = await Promise.all([import("./tr-review.ts"), import("./glossary.ts")]);
  const [res, trad, fix] = await Promise.all([gjFetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null), toTraditional(), glossaryFixer(db)]);
  if (!res?.ok) return null;
  const vtt = (await res.text()).slice(0, 2_000_000);
  const tidy = /[\u3040-\u30ff]/.test(vtt) ? fix : (t: string) => fix(trad(t)); // 有假名＝日文，漢字不轉
  return parseVtt(vtt).map((c) => ({ ...c, t: tidy(c.t) }));
}
/** 這支影片的字幕（整支）：第一次有人看時讀進來記住；對方沒有字幕記成 []，隔天資料重查時再問一次。 */
export async function gjCues(db: D1Database, id: string): Promise<CaptionCue[]> {
  const r = await db.prepare("SELECT cues FROM gj_videos WHERE id = ?").bind(id).first<{ cues: string }>();
  if (!r) return [];
  if (r.cues) return JSON.parse(r.cues) as CaptionCue[];
  const page = await readGjPage(id).catch(() => undefined);
  if (page === undefined) return [];
  const cues = page?.captions ? await readGjCaptions(db, page.captions.url) : [];
  if (!cues) return [];
  await db.prepare("UPDATE gj_videos SET cues = ?, cap_url = ?, cap_label = ? WHERE id = ?").bind(JSON.stringify(cues), page?.captions?.url ?? "", page?.captions?.label ?? "", id).run();
  return cues;
}

/** 乾淨世界嵌入頁 → 影片資料。頁面把資料拆成好幾段字串放在程式碼裡，先接回來再找這支影片的欄位。 */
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
  const made = [...before.matchAll(/"created_at":(\d{13})/g)].at(-1)?.[1]; // 上傳時間
  const stream = file(text("video_url"), ".m3u8");
  const locked = /"no_access_right":true/.test(after) || !![...before.matchAll(/"encrypt_method":"([^"]*)"/g)].at(-1)?.[1];
  return {
    source: "ganjing",
    id,
    title: (text("title") ?? "").trim().slice(0, 200) || "乾淨世界影片",
    seconds: num(/"duration":([\d.]+)/.exec(after)?.[1]) || null,
    width: num(/"width":(\d+)/.exec(size)?.[1]) || null,
    height: num(/"height":(\d+)/.exec(size)?.[1]) || null,
    poster: /^https:\/\//.test(text("poster_url") ?? "") ? text("poster_url")! : text("image_auto_url") ?? null,
    day: made ? taipeiDay(new Date(Number(made)).toISOString()) : null,
    hls: locked ? null : stream,
    captions: locked ? null : pickCaptions(after, [...before.matchAll(/"caption_url":"([^"]*)"/g)].at(-1)?.[1]),
    embed: `https://www.ganjingworld.com/embed/${id}`,
    note: locked ? NOTE_LOCKED : stream ? null : NOTE_WAIT,
  };
}

import { ensureCourseNo } from "./core/course-admin.ts";
import { classifyLink } from "./links.ts";
import type { D1Database, D1PreparedStatement, Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";
import { shrinkImage } from "./image-store.ts";
import { youtubeId } from "./api.ts";
import { taipeiDay } from "./youtube.ts";
import { gjPlaylistOf, gjWatchUrl, isGjId } from "./contract/ganjing.ts";
import { expandGj, gjMinutes, readGjPlaylist, type GjVideo } from "./core/ganjing.ts";
import { runPlaylistCourse } from "./u40-import.ts";
import { droppedVideos, dupNote, scanVideoDups, videoIdIn } from "./core/yt-dedupe.ts";
import { pausedNow } from "./core/guard.ts";

/** 同步一次的結果：imported＝新匯入幾支、dups＝其中幾支和別的影片重複（一樣上架，等杜杜龍決定；2026-12-23）。 */
type SyncOut = { imported: number; dups?: number; note: string };

type Job = { id: string; course_id: string; block_id: string; kind: "playlist" | "video" | "cover" | "photo" | "link"; url: string; title: string; start_sec: number | null };
const short = () => crypto.randomUUID().slice(0, 6);

/** 把新建的教材放到某區塊的最後面（區塊＝到下一個區塊標題之前），完整版影片永遠在最後；順序重新編號。 */
export async function placeInBlock(db: D1Database, courseId: string, blockId: string, newIds: string[]): Promise<void> {
  if (!newIds.length) return;
  const { results } = await db.prepare("SELECT id, kind, is_full FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number }>();
  const fresh = new Set(newIds);
  const rest = results.filter((r) => !fresh.has(r.id) && r.is_full !== 1);
  const at = rest.findIndex((r) => r.id === blockId);
  let end = at < 0 ? rest.length : at + 1;
  while (at >= 0 && end < rest.length && rest[end]!.kind !== "section") end++;
  const order = [...rest.slice(0, end).map((r) => r.id), ...newIds, ...rest.slice(end).map((r) => r.id), ...results.filter((r) => r.is_full === 1).map((r) => r.id)];
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
}

/** 把新建的教材放到這份清單所有教材（含區塊）的最前面，完整版影片永遠在最後；順序重新編號。 */
export async function placeOnTop(db: D1Database, courseId: string, newIds: string[]): Promise<void> {
  if (!newIds.length) return;
  const { results } = await db.prepare("SELECT id, kind, is_full FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number }>();
  const fresh = new Set(newIds);
  const rest = results.filter((r) => !fresh.has(r.id) && r.is_full !== 1);
  let at = rest.findIndex((r) => r.kind === "material" || r.kind === "section");
  if (at < 0) at = rest.length;
  const order = [...rest.slice(0, at).map((r) => r.id), ...newIds, ...rest.slice(at).map((r) => r.id), ...results.filter((r) => r.is_full === 1).map((r) => r.id)];
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
}

/**
 * 同步來的教材卡一律「日期最新的在最上面」（杜杜龍 2026-11-20 回報舊影片被放到最下面）：把這張卡的教材依活動日期由新到舊重排
 * （同一天維持原順序、沒有日期的放最後；章節在最前面、「完整版影片」在最後）。有區塊的卡是手動編排，不動。
 */
export async function sortMaterialsByDate(db: D1Database, courseId: string): Promise<number> {
  const { results } = await db.prepare("SELECT id, kind, is_full, event_date FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number; event_date: string | null }>();
  if (results.some((r) => r.kind === "section")) return 0;
  const lead = results.filter((r) => r.kind !== "material" && r.is_full !== 1);
  const mats = results.filter((r) => r.kind === "material" && r.is_full !== 1);
  const tail = results.filter((r) => r.is_full === 1);
  const sorted = [...mats].sort((a, b) => (b.event_date || "").localeCompare(a.event_date || "")); // Array.sort 是穩定排序：同一天維持原順序
  const order = [...lead, ...sorted, ...tail].map((r) => r.id);
  if (order.every((id, i) => id === results[i]!.id)) return 0;
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
  return order.length;
}

/** 名稱開頭的數字（阿拉伯數字或國字），沒有就是 null。 */
const leadNum = (title: string): number | null => {
  const m = /^\s*(\d+)/.exec(title);
  if (m) return Number(m[1]);
  const c = LEAD_CN.exec(title);
  return c ? cnToInt(c[1]!) : null;
};

/** 依名稱開頭的數字由小到大重排教材（杜杜龍 2026-12-11「從 1 開始排序」）；沒有數字的排在最後、維持原順序。有區塊的卡不動。 */
export async function sortMaterialsByNumber(db: D1Database, courseId: string): Promise<number> {
  const { results } = await db.prepare("SELECT id, kind, is_full, title FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number; title: string }>();
  if (results.some((r) => r.kind === "section")) return 0;
  const lead = results.filter((r) => r.kind !== "material" && r.is_full !== 1);
  const mats = results.filter((r) => r.kind === "material" && r.is_full !== 1);
  const tail = results.filter((r) => r.is_full === 1);
  const key = (t: string) => leadNum(t) ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...mats].sort((a, b) => key(a.title) - key(b.title));
  const order = [...lead, ...sorted, ...tail].map((r) => r.id);
  if (order.every((id, i) => id === results[i]!.id)) return 0;
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
  return order.length;
}

/** 依這份同步的排序規則整張重排（手動排序鎖定時不動）。 */
export async function resortSync(db: D1Database, sync: { course_id: string; sort_mode: string; sort_locked: number }): Promise<void> {
  if (sync.sort_locked) return;
  const mode = asSortMode(sync.sort_mode);
  if (mode === "date_desc") await sortMaterialsByDate(db, sync.course_id);
  else if (mode === "num_asc") await sortMaterialsByNumber(db, sync.course_id);
}

/** 國字數字轉成整數（零～九百九十九；「十一」「二十」「一百零五」「兩」都可以）。 */
export function cnToInt(s: string): number | null {
  const d: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  let total = 0;
  let cur = 0;
  for (const ch of s) {
    if (ch in d) cur = d[ch]!;
    else if (ch === "十") (total += (cur || 1) * 10), (cur = 0);
    else if (ch === "百") (total += (cur || 1) * 100), (cur = 0);
    else return null;
  }
  return total + cur;
}
/** 名稱開頭的國字數字，後面要接分隔符號（：、｜、空白…）才算，避免把「一場」「三年」這種字改掉。 */
const LEAD_CN = /^\s*([零〇一二兩三四五六七八九十百]+)(?=\s*[：:｜|、.．,，\s])/;
/** 開頭的國字數字改成阿拉伯數字（杜杜龍 2026-12-11：「二十一：一場…」→「21：一場…」）。 */
export const leadCnToArabic = (title: string): string => title.replace(LEAD_CN, (m, cn: string) => {
  const n = cnToInt(cn);
  return n === null ? m : m.replace(cn, String(n));
});

/** 同步的排序規則（杜杜龍 2026-11-20）。 */
export const SYNC_SORT_MODES = ["date_desc", "top", "bottom", "num_asc"] as const;
export type SyncSortMode = (typeof SYNC_SORT_MODES)[number];
export const SYNC_SORT_LABEL: Record<SyncSortMode, string> = { date_desc: "依日期新到舊（預設；已手動排序的卡，新影片也依日期插入正確位置，不動其餘）", top: "新影片放最上面（其餘不動）", bottom: "新影片放最後面（其餘不動）", num_asc: "依名稱開頭的數字由小到大（1、2、3…）" }; // 杜杜龍 2026-12-11
export const asSortMode = (v: unknown): SyncSortMode => ((SYNC_SORT_MODES as readonly unknown[]).includes(v) ? (v as SyncSortMode) : "date_desc");

/**
 * 新影片「依日期」插入（杜杜龍 2026-11-20：不論新舊影片，預設都照日期排，日期最新的在最上面，不是照加入時間）：
 * 用在使用者已手動排序（鎖定）的卡——既有教材的順序完全不動，每支新影片只插入到「第一個比它更舊的教材」前面；找不到就放在教材最後面。
 * 有區塊的卡是手動編排，新影片仍放最前面（placeOnTop）。
 */
async function placeByDate(db: D1Database, courseId: string, fresh: { id: string; date: string | null }[]): Promise<void> {
  if (!fresh.length) return;
  const { results } = await db.prepare("SELECT id, kind, is_full, event_date FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number; event_date: string | null }>();
  if (results.some((r) => r.kind === "section")) return placeOnTop(db, courseId, fresh.map((f) => f.id));
  const ids = new Set(fresh.map((f) => f.id));
  const list = results.filter((r) => !ids.has(r.id) && r.is_full !== 1).map((r) => ({ id: r.id, material: r.kind === "material", date: r.event_date || "" }));
  const tail = results.filter((r) => r.is_full === 1).map((r) => r.id);
  // 日期新的先插，同一天維持匯入順序
  for (const f of [...fresh].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    const d = f.date ?? "";
    let at = list.findIndex((e) => e.material && e.date < d);
    if (at < 0) {
      let last = -1;
      list.forEach((e, i) => e.material && (last = i));
      at = last >= 0 ? last + 1 : list.length;
    }
    list.splice(at, 0, { id: f.id, material: true, date: d });
  }
  const order = [...list.map((e) => e.id), ...tail];
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
}

/** 年份區塊的名稱（例如「2026年」）。 */
const YEAR_BLOCK = /^(\d{4})年$/;
/**
 * 依年份分區塊的卡（杜杜龍 2026-12-13：王老師小線對焦、會長翡翠鑽石會議用「2026年」這種區塊分類）：
 * 有任何一個區塊名稱是「YYYY年」就算。新影片放進自己年份的區塊、依日期新到舊插入；還沒有那一年的區塊就自動新增
 * （新的年份排在比它舊的年份區塊前面）。沒有日期的影片放在最新年份區塊的最後。回傳 false＝不是年份區塊的卡（照原規則）。
 */
export async function placeIntoYearBlocks(db: D1Database, courseId: string, fresh: { id: string; date: string | null }[]): Promise<boolean> {
  const { results } = await db.prepare("SELECT id, kind, is_full, title, event_date FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number; title: string; event_date: string | null }>();
  if (!results.some((r) => r.kind === "section" && YEAR_BLOCK.test(r.title.trim()))) return false;
  if (!fresh.length) return true;
  const ids = new Set(fresh.map((f) => f.id));
  type Row = { id: string; section: boolean; year: string | null; date: string };
  const list: Row[] = results.filter((r) => !ids.has(r.id) && r.is_full !== 1).map((r) => ({ id: r.id, section: r.kind === "section", year: r.kind === "section" ? YEAR_BLOCK.exec(r.title.trim())?.[1] ?? null : null, date: r.event_date || "" }));
  const tail = results.filter((r) => r.is_full === 1).map((r) => r.id);
  const inserts: D1PreparedStatement[] = [];
  for (const f of [...fresh].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    const d = f.date ?? "";
    const years = list.filter((e) => e.year).map((e) => e.year!);
    const y = /^\d{4}/.test(d) ? d.slice(0, 4) : years[0] ?? "";
    let head = list.findIndex((e) => e.year === y);
    if (head < 0) {
      // 還沒有這一年的區塊：新增在第一個「比它舊」的年份區塊前面（都比它新就放在最後一個年份區塊的內容之後）。
      const older = list.findIndex((e) => e.year && e.year < y);
      let at = older;
      if (at < 0) {
        const lastYear = list.map((e) => !!e.year).lastIndexOf(true);
        at = lastYear + 1;
        while (at < list.length && !list[at]!.section) at++;
      }
      const sid = `${courseId}-${short()}`;
      inserts.push(db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind, in_sheet) VALUES (?, ?, ?, ?, 0, 'demo', 'section', 1)").bind(sid, courseId, -900000 - inserts.length, `${y}年`));
      list.splice(at, 0, { id: sid, section: true, year: y, date: "" });
      head = at;
    }
    // 區塊內：第一個日期比它舊的教材前面；都比它新就放在區塊最後。
    let at = head + 1;
    while (at < list.length && !list[at]!.section && (!d || list[at]!.date >= d)) at++;
    list.splice(at, 0, { id: f.id, section: false, year: null, date: d });
  }
  const order = [...list.map((e) => e.id), ...tail];
  await db.batch([...inserts, db.prepare("UPDATE lessons SET position = -position WHERE course_id = ? AND position > 0").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
  return true;
}

/**
 * 這份同步有指定區塊（杜杜龍 2026-12-22：在區塊裡按「新增教材」匯入的清單，影片要放進那個區塊）：新影片只在那個區塊裡找位置，其他教材一律不動。
 * 依日期＝插在區塊裡第一個比它舊的前面；依數字＝插在第一個數字比它大的前面；放最上面＝區塊標題正下方；放最後面＝區塊最後。
 * 回傳 false＝那個區塊已經不在了（照沒有指定區塊的規則放）。
 */
export async function placeInSyncBlock(db: D1Database, courseId: string, blockId: string, mode: SyncSortMode, fresh: { id: string; date: string | null; title: string }[]): Promise<boolean> {
  const { results } = await db.prepare("SELECT id, kind, is_full, title, event_date FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; kind: string; is_full: number; title: string; event_date: string | null }>();
  const ids = new Set(fresh.map((f) => f.id));
  const list = results.filter((r) => !ids.has(r.id) && r.is_full !== 1).map((r) => ({ id: r.id, section: r.kind === "section", date: r.event_date || "", title: r.title }));
  const head = list.findIndex((e) => e.id === blockId && e.section);
  if (head < 0) return false;
  const num = (t: string) => leadNum(t) ?? Number.MAX_SAFE_INTEGER;
  let top = head + 1;
  for (const f of [...fresh].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    const d = f.date ?? "";
    let at = mode === "top" ? top++ : head + 1;
    if (mode !== "top") while (at < list.length && !list[at]!.section && (mode === "bottom" || (mode === "num_asc" ? num(list[at]!.title) <= num(f.title) : !d || list[at]!.date >= d))) at++;
    list.splice(at, 0, { id: f.id, section: false, date: d, title: f.title });
  }
  const order = [...list.map((e) => e.id), ...results.filter((r) => r.is_full === 1).map((r) => r.id)];
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
  return true;
}

/** 新影片放在這張卡教材的最後面（「完整版影片」仍在最後）；其餘順序不動。 */
async function placeAtEnd(db: D1Database, courseId: string, newIds: string[]): Promise<void> {
  if (!newIds.length) return;
  const { results } = await db.prepare("SELECT id, is_full FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string; is_full: number }>();
  const fresh = new Set(newIds);
  const rest = results.filter((r) => !fresh.has(r.id) && r.is_full !== 1).map((r) => r.id);
  const order = [...rest, ...newIds, ...results.filter((r) => r.is_full === 1).map((r) => r.id)];
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
}

export const nextPos = async (db: D1Database, courseId: string) => ((await db.prepare("SELECT COALESCE(MAX(position), 0) AS m FROM lessons WHERE course_id = ?").bind(courseId).first<{ m: number }>())?.m ?? 0) + 1;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

async function fetchImage(url: string, side: number): Promise<{ data: ArrayBuffer; type: string } | null> {
  const u = url.replace(/=w\d+(?=$|[-&])/, `=w${side}`);
  const res = await fetch(u, { headers: { accept: "image/*" } }).catch(() => null);
  const type = (res?.headers.get("content-type") ?? "").split(";")[0]!.trim();
  if (!res?.ok || !EXT[type]) return null;
  const data = await res.arrayBuffer();
  return data.byteLength > 0 && data.byteLength <= 8 * 1024 * 1024 ? { data, type } : null;
}

/** gj＝乾淨世界的影片（YouTube 沒有這一欄）。 */
export type PlItem = { id: string; title: string; date: string | null; gj?: GjVideo };
/** 讀 YouTube 播放清單（官方 API，最多 300 支）：略過私人／已刪除與 skip 裡已有的影片（讀到的也加進 skip，清單內重複的只留一支）。 */
export async function readPlaylist(key: string, playlistId: string, skip: Set<string>): Promise<{ items: PlItem[] } | { error: string }> {
  const items: PlItem[] = [];
  let token = "";
  for (let page = 0; page < 6; page++) {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${encodeURIComponent(playlistId)}&key=${encodeURIComponent(key)}${token ? `&pageToken=${token}` : ""}`, { headers: { accept: "application/json" } }).catch(() => null);
    if (!res?.ok) return { error: `讀取播放清單失敗（${res?.status ?? "連線錯誤"}）` };
    const data = (await res.json()) as { items?: { snippet?: { title?: string }; contentDetails?: { videoId?: string; videoPublishedAt?: string } }[]; nextPageToken?: string };
    for (const it of data.items ?? []) {
      const id = it.contentDetails?.videoId;
      const title = it.snippet?.title ?? "";
      if (!id || /^(private video|deleted video)$/i.test(title) || skip.has(id)) continue;
      skip.add(id);
      items.push({ id, title: title.slice(0, 120), date: taipeiDay(it.contentDetails?.videoPublishedAt) });
    }
    if (!data.nextPageToken) break;
    token = data.nextPageToken;
  }
  return { items };
}

/** 讀一份播放清單，YouTube、乾淨世界自動判斷（看清單編號；杜杜龍 2026-12-23）：略過 skip 裡已有的，讀到的也加進 skip。 */
export async function readList(env: Env, playlistId: string, skip: Set<string>): Promise<{ items: PlItem[]; /** 讀不到的影片（私人、已刪除…）要寫在同步結果裡的一句話。 */ lost?: string } | { error: string }> {
  if (!isGjId(playlistId)) return env.YOUTUBE_API_KEY ? readPlaylist(env.YOUTUBE_API_KEY, playlistId, skip) : { error: "尚未設定 YouTube 金鑰" };
  const list = await readGjPlaylist(env.DB, playlistId).catch(() => undefined);
  if (list === undefined) return { error: "乾淨世界現在連不上，請稍後再試" };
  if (!list) return { error: "乾淨世界找不到這份播放清單（可能已刪除或設為私人）" };
  const items = list.videos.filter((v) => !skip.has(v.id) && !!skip.add(v.id)).map((v): PlItem => ({ id: v.id, title: v.title.slice(0, 120), date: v.day, gj: v }));
  const lost = list.total - list.videos.length;
  return { items, ...(lost > 0 ? { lost: `清單共 ${list.total} 支，有 ${lost} 支讀不到（可能是私人、已刪除或還在處理）` } : {}) };
}
/** 清單裡的一支影片存成教材時的影片來源與分鐘數（YouTube 的分鐘數由排程補）。 */
const mediaOf = (it: PlItem): { type: "youtube" | "mux"; minutes: number } => (it.gj ? { type: "mux", minutes: gjMinutes(it.gj) } : { type: "youtube", minutes: 0 });

/**
 * 依影片標題判讀主辦中心（杜杜龍 2026-11-19）：標題裡有中央清單某中心的名稱（去掉尾巴代碼與「中心」二字）就算；
 * 先比完整名稱（取最長的唯一一個），沒有再比名稱最後兩個字（例：標題寫「屏東」→「圓滿屏東中心 221」），只有唯一符合才採用；
 * 沒寫或有歧義就回空字串（不勾任何中心）。centers 只能是中央清單（central_snapshots），不混入本地資料。
 */
export function guessCenter(title: string, centers: string[]): string {
  const core = (c: string) => c.replace(/\s*\d+\s*$/, "").replace(/中心$/, "").replace(/\s+/g, "");
  const t = title.replace(/\s+/g, "");
  const pick = (hits: string[]) => (hits.length === 1 ? hits[0]! : "");
  const full = centers.filter((c) => core(c).length >= 2 && t.includes(core(c)));
  if (full.length) {
    const longest = Math.max(...full.map((c) => core(c).length));
    return pick(full.filter((c) => core(c).length === longest));
  }
  const tail = centers.filter((c) => core(c).length >= 3 && t.includes(core(c).slice(-2)));
  return pick(tail);
}

/** 銅章會議這類「課程播放清單」匯入的欄位不照抄（其餘全部照示範課程的設定，包含費用、獎銜、審核群組、誰能瀏覽…）。 */
const NOT_COPIED = new Set(["id", "title", "subtitle", "host_unit", "host_center_key", "event_start", "event_end", "created_at", "updated_at", "edited_by_name", "edited_at", "created_by_sub", "sort_order", "series_order", "edm_key", "cover_key", "cover_bg_id", "art_version", "cover_rect", "edm_view_y", "url_name", "status", "teacher_rank", "teacher_title", "mat_url", "course_no"]);

/**
 * 播放清單 → 課程（杜杜龍 2026-11-19）：每支影片建一門課，設定照「示範課程」（job.course_id）複製；
 * 名稱＝「銅章會議X年X月」（X 取影片上傳日期），日期＝影片上傳日期，一個章節＝這支影片，主辦中心依標題判讀。
 * 先建成「草稿」，確認後再上架（note 會列出每支影片判讀的中心）。已經在同系列課程裡的影片不重複建立。
 */
async function runCoursePlaylist(db: D1Database, job: Job, key: string, have: Set<string>): Promise<{ imported: number; note: string }> {
  const tplId = job.block_id.slice("course:".length);
  const tpl = await db.prepare("SELECT * FROM courses WHERE id = ?").bind(tplId).first<Record<string, unknown>>();
  if (!tpl) return { imported: 0, note: "找不到示範課程" };
  const series = String(tpl.series ?? "");
  const dupes = await db.prepare("SELECT l.media_ref FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.series = ? AND l.media_ref IS NOT NULL").bind(series).all<{ media_ref: string }>();
  for (const r of dupes.results) have.add(r.media_ref);
  const read = await readPlaylist(key, job.url, have);
  if ("error" in read) return { imported: 0, note: read.error };
  if (!read.items.length) return { imported: 0, note: "沒有新的影片可匯入（可能都已存在，或清單是空的／非公開）" };
  const snap = await db.prepare("SELECT value FROM central_snapshots WHERE key = 'centers'").first<{ value: string }>();
  const centers: string[] = (() => { try { return (JSON.parse(snap?.value ?? "[]") as unknown[]).filter((x): x is string => typeof x === "string"); } catch { return []; } })();
  const cols = (await db.prepare("SELECT name FROM pragma_table_info('courses')").all<{ name: string }>()).results.map((c) => c.name).filter((c) => !NOT_COPIED.has(c));
  const prefix = String(tpl.title ?? "").replace(/\s*\d{4}\s*年.*$/, "").trim() || series;
  const lines: string[] = [];
  const stmts = [];
  for (const it of [...read.items].reverse()) {
    const date = it.date ?? "";
    const m = /^(\d{4})-(\d{2})/.exec(date);
    const name = m ? `${prefix}${m[1]}年${Number(m[2])}月` : prefix;
    const center = guessCenter(it.title, centers);
    const id = `c${short()}${short().slice(0, 1)}`;
    const base: Record<string, unknown> = { id, title: name, host_unit: center, host_center_key: center, event_start: date || null, status: "draft" };
    for (const c of cols) base[c] = tpl[c];
    const keys = Object.keys(base);
    stmts.push(db.prepare(`INSERT INTO courses (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).bind(...keys.map((k) => base[k] ?? null)));
    stmts.push(db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES (?, ?, 1, ?, 0, 'youtube', ?, 'material')").bind(`${id}-${short()}`, id, name, it.id));
    lines.push(`${name}｜${center || "（未判讀）"}｜${it.title}`);
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return { imported: read.items.length, note: lines.join("\n").slice(0, 4000) };
}

/** 剛匯入的教材和全站比一次，重複的記進 video_dups（杜杜龍 2026-12-23：重複的一樣上架，由他決定要不要合併）。比對失敗不影響同步。 */
const markDups = (env: Env, ids: string[]): Promise<number> => scanVideoDups(env.DB, env.YOUTUBE_API_KEY, { fresh: ids, budget: 60 }).then((r) => r.fresh, (e) => (console.error("video dups", e instanceof Error ? e.message : "error"), 0));

/**
 * 同步 YouTube 清單「依月份分課」（杜杜龍 2026-12-15 選方案 2，銅章會議）：每支新影片依上傳月份（台灣時間）放進同系列
 * 「示範課程名稱前綴＋X年X月」那門課（例如「銅章會議2026年12月」）；那個月還沒有課就照示範課程的設定建一門（直接上架，
 * 主辦中心依標題判讀）。同系列任何一門課已經有的影片不重複。示範課程＝youtube_syncs.course_id。
 */
export async function runMonthlySplit(env: Env, sync: { course_id: string; playlist_id: string; include_text: string }): Promise<SyncOut> {
  const db = env.DB;
  const tpl = await db.prepare("SELECT * FROM courses WHERE id = ?").bind(sync.course_id).first<Record<string, unknown>>();
  if (!tpl) return { imported: 0, note: "找不到示範課程" };
  const series = String(tpl.series ?? "");
  const have = new Set((await db.prepare("SELECT l.media_ref FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.series = ? AND l.media_ref IS NOT NULL").bind(series).all<{ media_ref: string }>()).results.map((r) => r.media_ref));
  const inSeries = (await db.prepare("SELECT id FROM courses WHERE series = ?").bind(series).all<{ id: string }>()).results.map((r) => r.id);
  for (const v of await droppedVideos(db, inSeries)) have.add(v); // 杜杜龍合併時決定不要的那一支
  const read = await readList(env, sync.playlist_id, have);
  if ("error" in read) return { imported: 0, note: read.error };
  const items = filterInclude(read.items, sync.include_text);
  if (!items.length) return { imported: 0, note: ["沒有新的影片（都已經同步過了）", read.lost].filter(Boolean).join("\n") };
  const snap = await db.prepare("SELECT value FROM central_snapshots WHERE key = 'centers'").first<{ value: string }>();
  const centers: string[] = (() => { try { return (JSON.parse(snap?.value ?? "[]") as unknown[]).filter((x): x is string => typeof x === "string"); } catch { return []; } })();
  const cols = (await db.prepare("SELECT name FROM pragma_table_info('courses')").all<{ name: string }>()).results.map((c) => c.name).filter((c) => !NOT_COPIED.has(c));
  const prefix = String(tpl.title ?? "").replace(/\s*\d{4}\s*年.*$/, "").trim() || series;
  const byTitle = new Map((await db.prepare("SELECT id, title FROM courses WHERE series = ?").bind(series).all<{ id: string; title: string }>()).results.map((r) => [r.title, r.id]));
  const lines: string[] = [];
  const added: string[] = [];
  for (const it of [...items].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))) {
    const tail = short();
    const date = it.date ?? "";
    const m = /^(\d{4})-(\d{2})/.exec(date);
    const name = m ? `${prefix}${m[1]}年${Number(m[2])}月` : prefix;
    let cid = byTitle.get(name);
    if (cid) {
      // 那個月已經有課：影片加成這門課的下一堂。
      await db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, event_date, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'material')").bind(added[added.push(`${cid}-${tail}`) - 1]!, cid, await nextPos(db, cid), it.title || name, mediaOf(it).minutes, mediaOf(it).type, it.id, date || null).run();
      lines.push(`${name}（加進現有的課）｜${it.title}`);
      continue;
    }
    const center = guessCenter(it.title, centers);
    cid = `c${short()}${short().slice(0, 1)}`;
    const base: Record<string, unknown> = { id: cid, title: name, host_unit: center, host_center_key: center, event_start: date || null, status: "published" };
    for (const c of cols) base[c] = tpl[c];
    const keys = Object.keys(base);
    await db.batch([
      db.prepare(`INSERT INTO courses (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).bind(...keys.map((k) => base[k] ?? null)),
      db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, event_date, kind) VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'material')").bind(added[added.push(`${cid}-${tail}`) - 1]!, cid, name, mediaOf(it).minutes, mediaOf(it).type, it.id, date || null),
    ]);
    await ensureCourseNo(db, cid); // 課程流水號（全站唯一）另外補，不照抄示範課程的
    byTitle.set(name, cid);
    lines.push(`${name}（新建課程）｜${center || "主辦中心未判讀"}｜${it.title}`);
  }
  const dups = await markDups(env, added);
  return { imported: items.length, dups, note: [dupNote(dups), read.lost, ...lines].filter(Boolean).join("\n").slice(0, 4000) };
}

async function runJob(env: Env, job: Job, key: string | undefined, side: number): Promise<{ imported: number; note: string }> {
  const db = env.DB;
  if (job.kind === "playlist") {
    if (!key) return { imported: 0, note: "尚未設定 YouTube 金鑰" };
    const have = new Set((await db.prepare("SELECT media_ref FROM lessons WHERE course_id = ? AND media_ref IS NOT NULL").bind(job.course_id).all<{ media_ref: string }>()).results.map((r) => r.media_ref));
    if (job.block_id.startsWith("course:")) return runCoursePlaylist(db, job, key, have);
    if (job.block_id.startsWith("pcourse:")) return runPlaylistCourse(db, job, key); // 一個播放清單＝一門課（U40創業學院，一次性）
    const read = await readPlaylist(key, job.url, have);
    if ("error" in read) return { imported: 0, note: read.error };
    const items = read.items;
    if (!items.length) return { imported: 0, note: "沒有新的影片可匯入（可能都已存在，或清單是空的／非公開）" };
    let pos = await nextPos(db, job.course_id);
    const ids = items.map(() => `${job.course_id}-${short()}`);
    await db.batch(items.map((it, i) => db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, event_date, kind) VALUES (?, ?, ?, ?, 0, 'youtube', ?, ?, 'material')").bind(ids[i]!, job.course_id, pos++, it.title || "影片", it.id, it.date)));
    await placeInBlock(db, job.course_id, job.block_id, ids);
    return { imported: items.length, note: "" };
  }
  if (job.kind === "video") {
    const vid = youtubeId(job.url);
    if (!vid) return { imported: 0, note: "不是有效的 YouTube 影片網址" };
    const id = `${job.course_id}-${short()}`;
    await db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, start_seconds, kind) VALUES (?, ?, ?, ?, 0, 'youtube', ?, ?, 'material')").bind(id, job.course_id, await nextPos(db, job.course_id), job.title.slice(0, 120) || "影片", vid, job.start_sec).run();
    await placeInBlock(db, job.course_id, job.block_id, [id]);
    return { imported: 1, note: "" };
  }
  if (job.kind === "link") {
    const u = new URL(job.url);
    const id = `${job.course_id}-${short()}`;
    await db.batch([
      db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES (?, ?, ?, ?, 0, 'demo', 'material')").bind(id, job.course_id, await nextPos(db, job.course_id), job.title.slice(0, 120) || "連結"),
      db.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES (?, ?, ?, ?, 'link', ?, ?, 'system')").bind(crypto.randomUUID(), id, job.course_id, job.title.slice(0, 120) || "連結", u.toString(), classifyLink(u)),
    ]);
    await placeInBlock(db, job.course_id, job.block_id, [id]);
    return { imported: 1, note: "" };
  }
  // cover / photo：下載圖片（依「圖片壓縮長邊」設定向來源要求縮小版）存進 R2
  const bucket = env.MEDIA;
  if (!bucket) return { imported: 0, note: "檔案儲存空間尚未啟用" };
  const raw = await fetchImage(job.url, side);
  if (!raw) return { imported: 0, note: "圖片下載失敗" };
  const shr = await shrinkImage(env, raw.data, raw.type, "general");
  const img = { data: shr.data, type: shr.type };
  const ext = EXT[img.type]!;
  if (job.kind === "cover") {
    const k = `lesson/${job.block_id}/${crypto.randomUUID()}.${ext}`;
    await bucket.put(k, img.data, { httpMetadata: { contentType: img.type } });
    await db.prepare("UPDATE lessons SET cover_key = ?, art_version = art_version + 1 WHERE id = ?").bind(k, job.block_id).run();
    return { imported: 1, note: "" };
  }
  const id = `${job.course_id}-${short()}`;
  const k = `file/${job.course_id}/${crypto.randomUUID()}/photo.${ext}`;
  await bucket.put(k, img.data, { httpMetadata: { contentType: img.type } });
  const name = `${job.title || "照片"}.${ext}`;
  await db.batch([
    db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES (?, ?, ?, ?, 0, 'demo', 'material')").bind(id, job.course_id, await nextPos(db, job.course_id), (job.title || "照片").slice(0, 120)),
    db.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, r2_key, size, content_type, kind, att_type, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'file', 'image', 'system')").bind(crypto.randomUUID(), id, job.course_id, name, k, img.data.byteLength, img.type),
  ]);
  await placeInBlock(db, job.course_id, job.block_id, [id]);
  return { imported: 1, note: "" };
}

/** 排程處理匯入工作（每次最多 8 個，依 seq 順序）；沒有待處理的工作時只有一個很小的查詢。 */
export async function processImportJobs(env: Env, limit = 8): Promise<number> {
  const { results } = await env.DB.prepare("SELECT id, course_id, block_id, kind, url, title, start_sec FROM import_jobs WHERE status = 'pending' ORDER BY seq, created_at LIMIT ?").bind(limit).all<Job>();
  if (!results.length) return 0;
  const side = (await loadConfig(env.DB)).app.imageMaxSide;
  for (const job of results) {
    if (await pausedNow()) break; // 還沒做的維持 pending，恢復後接著做
    let out: { imported: number; note: string };
    try {
      out = await runJob(env, job, env.YOUTUBE_API_KEY, side);
    } catch (e) {
      out = { imported: 0, note: e instanceof Error ? e.message.slice(0, 200) : "error" };
    }
    // 沒金鑰的播放清單留著等金鑰設好再做；其他失敗標記 failed（note 寫原因）。
    if (job.kind === "playlist" && !env.YOUTUBE_API_KEY) continue;
    await env.DB.prepare("UPDATE import_jobs SET status = ?, imported = ?, note = ?, done_at = ? WHERE id = ?").bind(out.imported > 0 || out.note.startsWith("沒有新的") ? "done" : "failed", out.imported, out.note, new Date().toISOString(), job.id).run();
  }
  return results.length;
}

/** 貼上的播放清單網址 → 清單編號，YouTube、乾淨世界自動判斷（杜杜龍 2026-12-23）；乾淨世界的短網址也認得。不是清單網址回 null，連不上丟錯誤。 */
export async function listIdOf(input: string): Promise<string | null> {
  return playlistIdOf(input) ?? gjPlaylistOf(await expandGj(input));
}

/** 從 YouTube 播放清單網址取出清單編號（list= 參數，或直接貼清單編號）；不是清單網址回 null。 */
export function playlistIdOf(input: string): string | null {
  const t = input.trim();
  if (/^[A-Za-z0-9_-]{10,60}$/.test(t) && /^(PL|UU|OL|FL|RD)/.test(t)) return t;
  try {
    const u = new URL(t);
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) return null;
    const id = u.searchParams.get("list");
    return id && /^[A-Za-z0-9_-]{10,60}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** 命名規則可用的代入欄位（設定頁顯示同一份說明）。 */
export const SYNC_FORMAT_HELP = "可用：{年}、{月}、{日}（年月日，影片標題寫的優先，沒有就用影片日期）、{主持}（從標題判讀，判讀不到就連同它所在的括號一起省略）、{標題}（影片原標題）、{上傳日期}（影片上傳日期，例如 2026年11月16日）";

/** 沒有填規則時的預設：「2026年11月 名稱（主持xxx）」。 */
export const defaultSyncFormat = (name: string): string => `{年}年{月}月 ${name}（主持{主持}）`;

/**
 * 同步清單產生的教材名稱（杜杜龍 2026-11-20）：依這份同步自己的「命名規則」代入。
 * 例：規則「{年}年{月}月{日}日 王老師小線對焦」＋影片日期 2026-03-14 →「2026年3月14日 王老師小線對焦」。
 * 年月先看影片標題裡寫的「2026年11月」，沒有就用影片日期；日期判讀不到的欄位連同後面的單位字（年／月／日）一起省略。
 */
/** 「移除文字」欄位（逗號、頓號或換行分開的多段文字）→ 清單。 */
export const parseStrip = (text: string | null | undefined): string[] => (text ?? "").split(/[\n,，、]+/).map((x) => x.trim()).filter(Boolean).slice(0, 20);

/** 只匯入標題包含的文字（杜杜龍 2026-12-11）：空白＝全部；多段（逗號、頓號、換行分開）任一段出現在影片標題就算。同一個播放清單依標題分給不同教材卡用。 */
export const filterInclude = <T extends { title: string }>(items: T[], text: string | null | undefined): T[] => {
  const keys = parseStrip(text);
  return keys.length ? items.filter((it) => keys.some((k) => it.title.includes(k))) : items;
};

export function syncTitle(format: string, videoTitle: string, date: string | null, strip: string[] = [], arabic = false): string {
  const t = videoTitle.replace(/\s+/g, " ");
  const ym = /(\d{4})\s*年\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*[日號])?/.exec(t);
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "");
  const year = ym ? ym[1]! : d ? d[1]! : "";
  const month = ym ? String(Number(ym[2])) : d ? String(Number(d[2])) : "";
  // 日：標題有寫就用；否則影片日期的月份與（標題或影片）月份一致時才用影片日期。
  const day = ym?.[3] ? String(Number(ym[3])) : d && (!ym || Number(ym[2]) === Number(d[2])) ? String(Number(d[3])) : "";
  const host = /主持(?:人)?\s*[:：]?\s*([^\s（）()【】[\]|｜,，、/／\-－—~～]{1,8})/.exec(t)?.[1] ?? "";
  const out = format
    .replace(/[（(][^（）()]*\{主持\}[^（）()]*[）)]/g, (m) => (host ? m : ""))
    .replace(/\{上傳日期\}/g, d ? `${d[1]}年${Number(d[2])}月${Number(d[3])}日` : "")
    .replace(/\{年\}\s*年?/g, year ? `${year}年` : "")
    .replace(/\{月\}\s*月?/g, month ? `${month}月` : "")
    .replace(/\{日\}\s*[日號]?/g, day ? `${day}日` : "")
    .replace(/\{主持\}/g, host)
    .replace(/\{標題\}/g, t);
  // 移除指定的文字（杜杜龍 2026-11-23）：對最後產生的名稱做，所以影片標題與規則裡的字都能移除。
  const name = strip.reduce((acc, x) => acc.split(x).join(""), out).replace(/\s+/g, " ").trim();
  return arabic ? leadCnToArabic(name) : name;
}

/** 一批新影片的教材名稱：同批或和卡內原有的教材同名就加「（月/日）」；規則含 {日} 時不加。匯入與預覽共用。 */
export function syncNamesFor(items: { title: string; date: string | null }[], fmt: string, strip: string[], existing: Set<string>, arabic = false): string[] {
  const base = items.map((it) => syncTitle(fmt, it.title, it.date, strip, arabic).slice(0, 120) || it.title);
  const count = new Map<string, number>();
  for (const n of base) count.set(n, (count.get(n) ?? 0) + 1);
  const hasDay = fmt.includes("{日}") || fmt.includes("{上傳日期}");
  return base.map((n, i) => {
    if (hasDay || ((count.get(n) ?? 0) < 2 && !existing.has(n))) return n;
    const d = /^\d{4}-(\d{2})-(\d{2})/.exec(items[i]!.date ?? "");
    return d ? `${n}（${Number(d[1])}/${Number(d[2])}）` : n;
  });
}

/** 這張卡已經有的影片編號（YouTube、乾淨世界）：影片來源，加上存成外部連結的影片網址（沒勾「使用行動大學播放器」的），同步時都不重複匯入。 */
export async function existingVideoIds(db: D1Database, courseId: string): Promise<Set<string>> {
  const have = new Set((await db.prepare("SELECT media_ref FROM lessons WHERE course_id = ? AND media_ref IS NOT NULL").bind(courseId).all<{ media_ref: string }>()).results.map((r) => r.media_ref));
  const links = await db.prepare("SELECT link_url FROM lesson_attachments WHERE course_id = ? AND kind = 'link' AND att_type IN ('youtube', 'ganjing')").bind(courseId).all<{ link_url: string }>();
  for (const r of links.results) {
    const id = videoIdIn(r.link_url);
    if (id) have.add(id);
  }
  return have;
}

/**
 * 同步一份播放清單（YouTube 或乾淨世界，看清單編號自動判斷，杜杜龍 2026-12-23）到教材卡（杜杜龍 2026-11-20）：只加這張卡還沒有的影片；和別的影片重複的一樣上架，由杜杜龍在「重複影片」決定（杜杜龍 2026-12-23，core/yt-dedupe.ts），
 * 每支影片一個教材（不開區塊），名稱依 syncTitle，日期＝影片日期，分鐘數由排程補。結果記在這份同步設定上。
 */
export async function runYoutubeSync(env: Env, syncId: string): Promise<SyncOut> {
  const db = env.DB;
  const sync = await db.prepare("SELECT id, url, playlist_id, course_id, title_prefix, title_format, strip_text, include_text, arabic_num, sort_mode, sort_locked, use_app_player, split_monthly, block_id FROM youtube_syncs WHERE id = ?").bind(syncId).first<{ block_id: string; split_monthly: number;  arabic_num: number; include_text: string; use_app_player: number; strip_text: string; id: string; url: string; playlist_id: string; course_id: string; title_prefix: string; title_format: string; sort_mode: string; sort_locked: number }>();
  if (!sync) return { imported: 0, note: "找不到這個同步設定" };
  const finish = async (out: SyncOut) => {
    // 只有「依日期新到舊」且沒有被手動鎖定時，才整張重排（手動排序永遠優先，杜杜龍 2026-11-20）。
    await resortSync(db, sync);
    await db.prepare("UPDATE youtube_syncs SET last_synced_at = ?, last_imported = ?, last_note = ? WHERE id = ?").bind(new Date().toISOString(), out.imported, out.note.slice(0, 600), syncId).run();
    return out;
  };
  if (!env.YOUTUBE_API_KEY && !isGjId(sync.playlist_id)) return finish({ imported: 0, note: "尚未設定 YouTube 金鑰" });
  // 依月份分課（銅章會議）：不改名、不重排示範課程，每支影片放進當月那門課。
  if (sync.split_monthly === 1) {
    const out = await runMonthlySplit(env, sync).catch((e): SyncOut => ({ imported: 0, note: `同步失敗：${(e as Error).message}` }));
    await db.prepare("UPDATE youtube_syncs SET last_synced_at = ?, last_imported = ?, last_note = ? WHERE id = ?").bind(new Date().toISOString(), out.imported, out.note.slice(0, 600), syncId).run();
    return out;
  }
  // 同步＝新舊一起變（杜杜龍 2026-12-06）：先把已匯入的舊教材依目前的命名規則與移除文字改名，再匯入新影片。
  const renamed = await renameYoutubeSync(env, syncId).catch(() => ({ renamed: 0, note: "" }));
  const finishAll = renamed.renamed ? async (out: SyncOut) => finish({ ...out, note: `已更新 ${renamed.renamed} 個舊教材名稱\n${out.note}` }) : finish;
  const have = await existingVideoIds(db, sync.course_id);
  for (const v of await droppedVideos(db, [sync.course_id])) have.add(v); // 杜杜龍合併時決定不要的那一支
  const read = await readList(env, sync.playlist_id, have);
  if ("error" in read) return finishAll({ imported: 0, note: read.error });
  const picked = filterInclude(read.items, sync.include_text);
  if (!picked.length) return finishAll({ imported: 0, note: ["沒有新的影片（都已經同步過了）", read.lost].filter(Boolean).join("\n") });
  // 最新的在最上面（杜杜龍 2026-11-20）：新影片依日期由新到舊，加在這份清單所有教材的最前面。
  const items = [...picked].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const pos = await nextPos(db, sync.course_id);
  const ids = items.map(() => `${sync.course_id}-${short()}`);
  const lines: string[] = read.lost ? [read.lost] : [];
  // 名稱一樣的教材才加日期（杜杜龍 2026-11-20）：同一批裡、或和這張卡原本就有的教材同名，就在名稱後面加「（月/日）」。
  const existing = new Set((await db.prepare("SELECT title FROM lessons WHERE course_id = ?").bind(sync.course_id).all<{ title: string }>()).results.map((r) => r.title));
  const names = syncNamesFor(items, sync.title_format || defaultSyncFormat(sync.title_prefix), parseStrip(sync.strip_text), existing, sync.arabic_num === 1);
  // 使用行動大學播放器（杜杜龍 2026-11-24，預設）：存成影片來源在 App 內播放；沒勾＝存成外部連結，點了開新網頁到 YouTube（乾淨世界）。乾淨世界設了觀看限制的影片一律存成外部連結。
  const appPlayer = sync.use_app_player !== 0;
  await db.batch(
    items.flatMap((it, i) => {
      const name = names[i]!;
      lines.push(`${name}｜${it.title}`);
      // 寫入前最後一道：排程和手動同步剛好同時跑時，另一邊已經寫進去的就不再寫
      const m = mediaOf(it);
      if (appPlayer && (!it.gj || it.gj.hls)) return [db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, event_date, kind) SELECT ?1, ?2, ?3, ?4, ?7, ?8, ?5, ?6, 'material' WHERE NOT EXISTS (SELECT 1 FROM lessons WHERE course_id = ?2 AND media_type = ?8 AND media_ref = ?5)").bind(ids[i]!, sync.course_id, pos + i, name, it.id, it.date, m.minutes, m.type)];
      return [
        db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, event_date, kind) VALUES (?, ?, ?, ?, ?, 'demo', ?, 'material')").bind(ids[i]!, sync.course_id, pos + i, name, m.minutes, it.date),
        db.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES (?, ?, ?, ?, 'link', ?, ?, 'system')").bind(crypto.randomUUID(), ids[i]!, sync.course_id, name, it.gj ? gjWatchUrl(it.id) : `https://www.youtube.com/watch?v=${it.id}`, it.gj ? "ganjing" : "youtube"),
      ];
    }),
  );
  const dups = await markDups(env, ids); // 重複的一樣上架，記進「重複影片」等杜杜龍決定
  if (dups) lines.unshift(dupNote(dups));
  // 新影片的位置：依排序規則。依日期（預設）：沒鎖定＝finish 時整張重排；已手動排序鎖定＝只把新影片依日期插入、不動其餘。
  // 「放最上面」「放最後面」是使用者明確選的規則，照選的放，其餘順序一律不動。
  const mode = asSortMode(sync.sort_mode);
  const fresh = items.map((it, i) => ({ id: ids[i]!, date: it.date, title: names[i]! }));
  if (sync.block_id) {
    if (await placeInSyncBlock(db, sync.course_id, sync.block_id, mode, fresh)) return finishAll({ imported: items.length, dups, note: lines.join("\n").slice(0, 600) });
    lines.unshift("指定的區塊已經刪除，這次放在整張卡裡；請按「修改規則」重新選區塊");
  }
  if (mode === "date_desc" && (await placeIntoYearBlocks(db, sync.course_id, fresh))) return finishAll({ imported: items.length, dups, note: lines.join("\n").slice(0, 600) }); // 依年份分區塊的卡（杜杜龍 2026-12-13）
  if (mode === "bottom") await placeAtEnd(db, sync.course_id, ids);
  else if (mode === "top") await placeOnTop(db, sync.course_id, ids);
  else if (mode === "num_asc") await placeAtEnd(db, sync.course_id, ids); // 馬上會在 finish 依數字整張重排（鎖定時就放最後面）
  else if (sync.sort_locked) await placeByDate(db, sync.course_id, fresh);
  else await placeOnTop(db, sync.course_id, ids); // 馬上會在 finish 依日期整張重排
  return finishAll({ imported: items.length, dups, note: lines.join("\n").slice(0, 600) });
}

/**
 * 依這份同步目前的命名規則，重新命名「已經匯入」的教材（杜杜龍 2026-11-20：改規則後，舊的也要跟著改）。
 * 重新讀播放清單取得影片標題與日期，只改名稱、不動其他欄位；同名時一樣加「（月/日）」。
 */
export async function renameYoutubeSync(env: Env, syncId: string): Promise<{ renamed: number; note: string }> {
  const db = env.DB;
  const sync = await db.prepare("SELECT playlist_id, course_id, title_prefix, title_format, strip_text, include_text, arabic_num, sort_mode, sort_locked, split_monthly FROM youtube_syncs WHERE id = ?").bind(syncId).first<{ split_monthly: number;  arabic_num: number; include_text: string; strip_text: string; playlist_id: string; course_id: string; title_prefix: string; title_format: string; sort_mode: string; sort_locked: number }>();
  if (!sync) return { renamed: 0, note: "找不到這個同步設定" };
  if (sync.split_monthly === 1) return { renamed: 0, note: "依月份分課的清單不重新命名（課程名稱固定是「X年X月」）" };
  const read = await readList(env, sync.playlist_id, new Set());
  if ("error" in read) return { renamed: 0, note: read.error };
  const rows = (await db.prepare("SELECT id, media_ref, title FROM lessons WHERE course_id = ? AND kind = 'material' AND media_type IN ('youtube', 'mux') AND media_ref IS NOT NULL").bind(sync.course_id).all<{ id: string; media_ref: string; title: string }>()).results;
  const byVideo = new Map(filterInclude(read.items, sync.include_text).map((it) => [it.id, it]));
  const targets = rows.filter((r) => byVideo.has(r.media_ref));
  const fmt = sync.title_format || defaultSyncFormat(sync.title_prefix);
  const base = targets.map((r) => syncTitle(fmt, byVideo.get(r.media_ref)!.title, byVideo.get(r.media_ref)!.date, parseStrip(sync.strip_text), sync.arabic_num === 1).slice(0, 120) || r.title);
  const count = new Map<string, number>();
  for (const n of base) count.set(n, (count.get(n) ?? 0) + 1);
  const stmts = targets.flatMap((r, i) => {
    let name = base[i]!;
    if (!fmt.includes("{日}") && !fmt.includes("{上傳日期}") && (count.get(name) ?? 0) >= 2) {
      const d = /^\d{4}-(\d{2})-(\d{2})/.exec(byVideo.get(r.media_ref)!.date ?? "");
      if (d) name = `${name}（${Number(d[1])}/${Number(d[2])}）`;
    }
    return name === r.title ? [] : [db.prepare("UPDATE lessons SET title = ? WHERE id = ?").bind(name, r.id)];
  });
  if (stmts.length) await db.batch(stmts);
  await resortSync(db, sync);
  return { renamed: stmts.length, note: stmts.length ? `已重新命名 ${stmts.length} 個教材` : "名稱都已經符合命名規則" };
}

/** 排程：還沒同步過的同步設定，自動做第一次同步（之後都是手動按「同步」；每次最多 2 份）。 */
export async function processFirstSyncs(env: Env): Promise<number> {
  // 沒有 YouTube 金鑰時，YouTube 的清單留著等，乾淨世界的照做（清單編號 1 開頭）。
  const { results } = await env.DB.prepare(`SELECT id FROM youtube_syncs WHERE last_synced_at IS NULL${env.YOUTUBE_API_KEY ? "" : " AND playlist_id LIKE '1%'"} ORDER BY created_at LIMIT 2`).all<{ id: string }>();
  for (const r of results) {
    if (await pausedNow()) break;
    await runYoutubeSync(env, r.id);
  }
  return results.length;
}

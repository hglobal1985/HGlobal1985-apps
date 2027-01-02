/** 儲存空間：每天半夜把整個檔案桶數一次、分好類存起來；後台那一頁只讀存好的那一份，打開很快。 */
import { type BigFile, DEPOT, type FileRole, type FileType, type RoleSize, type StoragePage, twDay, TYPE_LABEL, typeOfFile } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, row, rows, st, write } from "../../kernel/db.ts";
import { type Job, enqueue } from "../../kernel/jobs.ts";
import { centerPath } from "../catalog/index.ts";
import { saveLoose } from "../media/library.ts";
import { isFat, saveFat } from "../media/shrink.ts";

/** 算誰的：u:<中心編號>、hq（寰宇總部，全站共用的）、member（會員自己放的）、auto（系統自動做的）。 */
type Use = { role: FileRole; owner: string; /** 給「最大的檔案」看的名字。 */ name?: string; course?: string; member?: string };
type Put = (key: string | null | undefined, use: Use) => void;
type Hosts = Map<string, string>;
type Row = Record<string, string | null>;
/**
 * 存檔案的每一張表：裡面的檔案算哪一類、算誰的。新增有檔案的表，這裡要多一行（tests/storage.test.ts 會擋）。
 * 一個檔案被好幾個地方用，算排在前面的那一個。
 */
export const FILE_TABLES: Record<string, { sql: string; to: (r: Row, put: Put, hosts: Hosts) => void }> = {
  attachments: {
    sql: "SELECT a.file_key, a.name, l.course_id FROM attachments a JOIN lessons l ON l.id = a.lesson_id WHERE a.file_key IS NOT NULL",
    to: (r, put, hosts) => put(r.file_key, { role: typeOfFile(r.file_key ?? "") === "sound" ? "sound" : "material", owner: hosts.get(r.course_id!) ?? "hq", name: r.name!, course: r.course_id! }),
  },
  locker_files: { sql: "SELECT file_key, thumb_key, owner_id FROM locker_files WHERE file_key IS NOT NULL OR thumb_key IS NOT NULL", to: (r, put) => [r.file_key, r.thumb_key].forEach((k) => put(k, r.owner_id === DEPOT ? { role: "material", owner: "hq", name: "課程檔案下載" } : { role: "cloud", owner: "member", member: r.owner_id! })) },
  courses: { sql: "SELECT id, title, edm_key, cover_key, posters_json FROM courses WHERE edm_key IS NOT NULL OR cover_key IS NOT NULL OR posters_json <> '[]'", to: (r, put, hosts) => [r.edm_key, r.cover_key, ...parse<string[]>(r.posters_json, [])].forEach((k) => put(k, { role: "pic", owner: hosts.get(r.id!) ?? "hq", name: r.title!, course: r.id! })) },
  lessons: { sql: "SELECT course_id, title, cover_key, still_key FROM lessons WHERE cover_key IS NOT NULL OR still_key IS NOT NULL", to: (r, put, hosts) => [r.cover_key, r.still_key].forEach((k) => put(k, { role: "pic", owner: hosts.get(r.course_id!) ?? "hq", name: r.title!, course: r.course_id! })) },
  blocks: { sql: "SELECT course_id, title, cover_key, poster_key FROM blocks WHERE cover_key IS NOT NULL OR poster_key IS NOT NULL", to: (r, put, hosts) => [r.cover_key, r.poster_key].forEach((k) => put(k, { role: "pic", owner: hosts.get(r.course_id!) ?? "hq", name: r.title!, course: r.course_id! })) },
  photos: {
    sql: "SELECT p.kind, p.target_id, p.file_key, p.video_key, b.course_id FROM photos p LEFT JOIN blocks b ON p.kind = 'block' AND b.id = p.target_id",
    to: (r, put, hosts) => [r.file_key, r.video_key].forEach((k) => put(k, { role: "pic", owner: r.kind === "center" ? `u:${r.target_id}` : r.course_id ? (hosts.get(r.course_id) ?? "hq") : "hq", name: r.kind === "center" ? "中心的照片" : r.kind === "recipe" ? "食譜的照片" : "相簿", ...(r.course_id ? { course: r.course_id } : {}) })),
  },
  center_files: { sql: "SELECT unit_id, name, file_key FROM center_files WHERE file_key IS NOT NULL", to: (r, put) => put(r.file_key, { role: "material", owner: `u:${r.unit_id}`, name: r.name! }) },
  center_schedules: { sql: "SELECT unit_id, ym, pic_key FROM center_schedules", to: (r, put) => put(r.pic_key, { role: "pic", owner: `u:${r.unit_id}`, name: `${r.ym} 課表` }) },
  person_photos: { sql: "SELECT p.orig_key, p.cover_key, n.name FROM person_photos p JOIN people n ON n.id = p.person_id", to: (r, put) => [r.orig_key, r.cover_key].forEach((k) => put(k, { role: "pic", owner: "hq", name: `${r.name} 的照片` })) },
  series: { sql: "SELECT name, edm_key, cover_key, posters_json FROM series", to: (r, put) => [r.edm_key, r.cover_key, ...parse<string[]>(r.posters_json, [])].forEach((k) => put(k, { role: "pic", owner: "hq", name: r.name! })) },
  brands: { sql: "SELECT name, logo_key, bg_key FROM brands", to: (r, put) => [r.logo_key, r.bg_key].forEach((k) => put(k, { role: "pic", owner: "hq", name: r.name! })) },
  list_backdrops: { sql: "SELECT name, pic_key FROM list_backdrops", to: (r, put) => put(r.pic_key, { role: "pic", owner: "hq", name: r.name! }) },
  clips: { sql: "SELECT title, file_key, cover_key FROM clips", to: (r, put) => [r.file_key, r.cover_key].forEach((k) => put(k, { role: "clip", owner: "hq", name: r.title || "開場短影音" })) },
  frames: { sql: "SELECT file_key FROM frames WHERE file_key IS NOT NULL", to: (r, put) => put(r.file_key, { role: "small", owner: "auto" }) },
  reel_frames: { sql: "SELECT image_key FROM reel_frames WHERE image_key IS NOT NULL", to: (r, put) => put(r.image_key, { role: "small", owner: "auto" }) },
  // 逐字稿用的聲音：看位置就知道（下面的 byPlace）。
  transcripts: { sql: "SELECT audio_key FROM transcripts WHERE audio_key IS NOT NULL", to: () => undefined },
  yt_audio: { sql: "SELECT audio_key FROM yt_audio", to: () => undefined },
  yt_small: { sql: "SELECT audio_key FROM yt_small", to: () => undefined },
  // 檔案自己的縮圖，跟著檔案算：檔案沒有人在用，它也是。
  depot_versions: { sql: "SELECT name, file_key FROM depot_versions WHERE file_key IS NOT NULL", to: (r, put) => put(r.file_key, { role: "material", owner: "hq", name: `${r.name}（以前的版本）` }) },
  depot_tags: { sql: "SELECT ref, logo_key, bg_key FROM depot_tags WHERE logo_key IS NOT NULL OR bg_key IS NOT NULL", to: (r, put) => [r.logo_key, r.bg_key].forEach((k) => put(k, { role: "pic", owner: "hq", name: r.ref! })) },
  blobs: { sql: "SELECT key, thumb_key FROM blobs WHERE thumb_key IS NOT NULL", to: () => undefined },
};
/** 每一個檔案現在是誰在用。 */
async function usesOf(b: Base): Promise<Map<string, Use>> {
  const hosts: Hosts = new Map((await rows<{ course_id: string; unit_id: string }>(b.db, "SELECT course_id, unit_id FROM course_hosts WHERE pos = 0 AND unit_id IS NOT NULL")).map((r) => [r.course_id, `u:${r.unit_id}`]));
  const uses = new Map<string, Use>();
  const put: Put = (key, use) => void (key && !uses.has(key) && uses.set(key, use));
  for (const t of Object.values(FILE_TABLES)) for (const r of await rows<Row>(b.db, t.sql)) t.to(r, put, hosts);
  // 直接播的錄音記在教材自己那一列（media_id＝r2:位置）。
  for (const r of await rows<Row>(b.db, "SELECT media_id, title, course_id FROM lessons WHERE media_id >= 'r2:' AND media_id < 'r2;'")) put(r.media_id!.slice(3), { role: "sound", owner: hosts.get(r.course_id!) ?? "hq", name: r.title!, course: r.course_id! });
  for (const r of await rows<{ key: string; thumb_key: string }>(b.db, FILE_TABLES.blobs!.sql)) if (uses.has(r.key)) put(r.thumb_key, uses.get(r.key)!);
  return uses;
}
/** 看位置就知道是什麼的（不在資料表裡）。 */
function byPlace(key: string): Use | null {
  // docimg/＝文件裡的插圖，等 AI 讀完上面的字就刪。
  if (key.startsWith("thumbs/") || key.startsWith("docimg/")) return { role: "small", owner: "auto" };
  if (key.startsWith("backup/") || key.startsWith("old-site/")) return { role: "backup", owner: "auto" };
  if (key.startsWith("yt-audio/") || key.startsWith("tr-audio/")) return { role: "voice", owner: "auto" };
  if (key.startsWith("clip/music/")) return { role: "clip", owner: "hq", name: "背景音樂" };
  return null;
}

type Pair = [bytes: number, files: number];
type Kept = Omit<BigFile, "path" | "sub"> & { type: FileType; owner: string; course?: string; member?: string };
/** file_days.info_json。 */
type Info = { roles?: Partial<Record<FileRole, { n: Pair; types: Partial<Record<FileType, number>> }>>; owners?: Record<string, Pair>; big?: Kept[] };
/** 每一類最多記幾個最大的。 */
const BIG = 12;

/** 背景：從頭到尾數一次。只看清單（一次一千個），不打開檔案。 */
export async function countFiles(j: Job): Promise<{ note: string }> {
  const uses = await usesOf(j);
  const trash = new Set((await rows<{ key: string }>(j.db, "SELECT key FROM file_trash")).map((r) => r.key));
  const roles: NonNullable<Info["roles"]> = {};
  const owners: Record<string, Pair> = {};
  const big = new Map<FileRole, Kept[]>();
  const week = j.ms - 7 * 86_400_000;
  const loose: { key: string; bytes: number; at: string }[] = [];
  const fat: { key: string; bytes: number }[] = [];
  let bytes = 0;
  let files = 0;
  let cursor: string | undefined;
  do {
    const page = await j.env.MEDIA.list({ limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects) {
      const type = typeOfFile(o.key);
      const u: Use = byPlace(o.key) ?? (trash.has(o.key) ? { role: "trash", owner: "auto" } : (uses.get(o.key) ?? { role: o.uploaded.getTime() > week ? "fresh" : "none", owner: "auto" }));
      bytes += o.size;
      files++;
      if (u.role === "none") loose.push({ key: o.key, bytes: o.size, at: o.uploaded.toISOString() });
      else if (u.role !== "trash" && isFat(o.key, o.size)) fat.push({ key: o.key, bytes: o.size });
      const r = (roles[u.role] ??= { n: [0, 0], types: {} });
      r.n[0] += o.size;
      r.n[1]++;
      r.types[type] = (r.types[type] ?? 0) + o.size;
      const w = (owners[u.owner] ??= [0, 0]);
      w[0] += o.size;
      w[1]++;
      if (u.role === "small" || u.role === "backup" || u.role === "voice") continue; // 系統自己做的，一個一個列出來沒有用
      const list = big.get(u.role) ?? [];
      if (list.length < BIG || o.size > list.at(-1)!.bytes) {
        list.push({ role: u.role, name: (u.name ?? "").slice(0, 80), bytes: o.size, type, owner: u.owner, ...(u.course ? { course: u.course } : {}), ...(u.member ? { member: u.member } : {}) });
        big.set(u.role, list.sort((a, b) => b.bytes - a.bytes).slice(0, BIG));
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await saveLoose(j, loose);
  await saveFat(j, fat);
  const info: Info = { roles, owners, big: [...big.values()].flat() };
  await write(j.events, [
    st(j.events, "INSERT OR REPLACE INTO file_days (day, at, bytes, files, info_json) VALUES (?, ?, ?, ?, ?)", twDay(j.ms), j.now, bytes, files, JSON.stringify(info)),
    // 以前的只留總數：每一類的大小看最新那一天就夠。
    st(j.events, "UPDATE file_days SET info_json = '{}' WHERE day < ? AND info_json <> '{}'", twDay(j.ms)),
  ]);
  return { note: `${files} 個檔案，${(bytes / 1024 ** 3).toFixed(1)} GB` };
}
export const askCount = (b: Base): Promise<void> => enqueue(b, { kind: "ops.storage", key: "ops.storage" });

/** GET /admin/storage */
export async function storagePage(c: Ctx): Promise<StoragePage> {
  const [[list], job, units, cat] = await Promise.all([
    many<[{ day: string; at: string; bytes: number; files: number; info_json: string }]>(c.events, st(c.events, "SELECT day, at, bytes, files, info_json FROM file_days ORDER BY day DESC LIMIT 62")),
    row<{ status: string }>(c.db, "SELECT status FROM jobs WHERE key = 'ops.storage'"),
    c.roster.units(),
    c.catalog(),
  ]);
  const now = list[0];
  const info = parse<Info>(now?.info_json ?? "{}", {});
  const who = await c.roster.cards([...new Set((info.big ?? []).flatMap((f) => f.member ?? []))]);
  const unitName = new Map(units.map((u) => [u.id, u]));
  const ownerName = (key: string): { name: string; path: string | null } => {
    if (key === "hq") return { name: "寰宇總部和全站共用", path: null };
    if (key === "member") return { name: "會員的雲端檔案", path: null };
    if (key === "auto") return { name: "系統自己做的", path: null };
    const u = unitName.get(key.slice(2));
    return u ? { name: u.name, path: centerPath(cat, u.id) } : { name: "已經沒有的中心", path: null };
  };
  const most = <T extends { bytes: number }>(x: T[]): T[] => x.sort((a, b) => b.bytes - a.bytes);
  const big = (info.big ?? []).map((f): BigFile => {
    const course = f.course ? cat.courses.get(f.course) : undefined;
    const name = f.member ? `${who.get(f.member)?.name ?? "已經刪除的帳號"} 的${TYPE_LABEL[f.type]}` : f.name || TYPE_LABEL[f.type];
    return { role: f.role, name, sub: [course && course.title !== f.name ? course.title : "", f.owner.startsWith("u:") ? ownerName(f.owner).name : "", f.member ? "" : TYPE_LABEL[f.type]].filter(Boolean).join("・"), bytes: f.bytes, path: course?.path ?? null };
  });
  return {
    at: now?.at ?? null,
    busy: job?.status === "wait" || job?.status === "run",
    bytes: now?.bytes ?? 0,
    files: now?.files ?? 0,
    roles: most(Object.entries(info.roles ?? {}).map(([key, r]): RoleSize => ({ key: key as FileRole, bytes: r!.n[0], files: r!.n[1], types: Object.entries(r!.types).map(([type, n]) => ({ type: type as FileType, bytes: n! })).sort((a, b) => b.bytes - a.bytes) }))),
    owners: most(Object.entries(info.owners ?? {}).map(([key, [bytes, files]]) => ({ key, ...ownerName(key), bytes, files }))),
    big: most(big),
    days: list.map((d) => ({ day: d.day, bytes: d.bytes })).reverse(),
  };
}
/** POST /admin/storage：現在重新數一次。 */
export async function countNow(c: Ctx): Promise<{ ok: true }> {
  await askCount(c);
  return { ok: true };
}

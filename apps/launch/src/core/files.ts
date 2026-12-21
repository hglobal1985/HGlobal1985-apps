/**
 * 檔案總管的核心（杜杜龍 2026-12-19 核准第一階段；規則見 docs/rules/file-manager.md）。
 * 項目＝locker_items 裡 owner_sub＝FM_OWNER 的列（和 LINE 雲頻道共用檔案頁、留言、讚、逐字稿、AI 摘要），附加資料在 file_meta，
 * 品牌標籤 file_brands，檔案本體在底層檔案庫（core/file-blobs.ts，同一份內容只存一份）。
 * 這裡負責：上傳（指紋比對、分段續傳）、清單（翻頁、照誰看得到過濾）、品牌數量、回收桶、版本、哪裡在用、品牌訂閱通知。
 */
import { FM_SEARCH_TEXT_MIN, FM_TEXT_MAX, FM_BATCH_MAX, FM_CHUNK_MB, FM_FILE_MAX_MB, FM_KEEP_VERSIONS, FM_NAME, FM_NOTE_MAX, FM_OWNER, FM_PAGE, FM_TRASH_DAYS, FILE_AUD_DEFAULT, FILE_AUD_LABEL, FM_NO_AUDIO_MSG, isAudioFile, fileAudOf, fileLevelOf, fileTypeOf, itemTypeOf, isFileAud, iworkAppOf, type FileAud, type FileBrand, type FileDetail, type FileHome, type FileItem, type FileSort, type FileSrc, type FileTrashRow, type FileType, type FileUploadStart, type FileUse, type FileVersion, type FileTagLinks, TAG_SLUG_RE } from "../contract/files.ts";
import { cleanEmoji } from "../contract/ui-config.ts";
import { forgetDocText } from "./doc-text.ts";
import { cleanLockerRule, lockerKindOf, type LockerRule } from "../contract/locker.ts";
import type { D1Database, D1PreparedStatement, Env } from "../d1.ts";
import { type Ctx, type Session, brandUrl, fail, notifyMerged, requireMember } from "./base.ts";
import { assertCentralCenters, parseExtraSharers } from "./course-fields.ts";
import { nameKey, sharerFaces } from "./sharers.ts";
import { addBlob, blobKey, blobRow, hashOfObject, isHash, releaseBlob, setBlobThumb, type BlobRow } from "./file-blobs.ts";
import { isFileManager } from "./files-access.ts";
import { manualTypeStmts, typeByOf } from "./item-type.ts";
import { ITEM_COLS, type Access, type ItemRow, accessMany, addLockerLink, canSeeRow, lockerRow, cleanName, fmRow, lockerId, lockerThumbOf, rawUrl, toItem } from "./locker.ts";

import { LIVE_SQL, fileLogs, fileStats, isExpired, logFiles, todayTw, type LogBy, type LogEntry } from "./file-stats.ts";
import { FILE_AUD_LABEL as AUD_TXT } from "../contract/files.ts";
const MB = 1024 * 1024;
const nowIso = () => new Date().toISOString();
const I_COLS = ITEM_COLS.split(", ").map((c) => `i.${c}`).join(", ");
export type FileRow = ItemRow & { ftype: FileType; aud: FileAud; ver: number; pages: number; fm_folder?: string; expire_on?: string };
type MetaRow = { item_id: string; ftype: string; aud: string; ver: number; pages: number; note: string; source: string; told: number; ver_by: string | null; ver_name: string; ver_at: string | null; updated_at: string };

// ---------- 誰可以做什麼 ----------

/** 看的人對檔案總管的權限（管理員＝全部；其他人照每個檔案的「誰看得到」）。 */
export async function fmAccess(ctx: Ctx): Promise<Access> {
  return (await accessMany(ctx, [fmRow()])).get(FM_OWNER)!;
}
export async function requireFileManager(ctx: Ctx): Promise<Session> {
  const s = requireMember(ctx);
  if (!(await isFileManager(ctx))) fail(403, "forbidden", `只有${FM_NAME}的管理員可以這樣做`);
  return s;
}
/** 讀檔案總管的一個項目（不是檔案總管的檔案＝找不到）。 */
export const fileRow = (db: D1Database, id: string) => db.prepare(`SELECT ${ITEM_COLS} FROM locker_items WHERE id = ? AND owner_sub = ?`).bind(id, FM_OWNER).first<ItemRow>();
const metaRow = (db: D1Database, id: string) => db.prepare("SELECT * FROM file_meta WHERE item_id = ?").bind(id).first<MetaRow>();

/** 畫面送來的「誰看得到」→ 要存的權限、條件與分類。中心名稱必須在中央清單裡（資料正本規則）。 */
export async function levelFromBody(ctx: Ctx, audRaw: unknown, ruleRaw: unknown): Promise<{ level: string; rule: string | null; aud: FileAud }> {
  const aud = isFileAud(audRaw) ? audRaw : FILE_AUD_DEFAULT;
  const lv = fileLevelOf(aud, cleanLockerRule(ruleRaw));
  const rule: LockerRule | null = lv.rule ? cleanLockerRule(lv.rule) : null;
  if (rule?.centers?.length) await assertCentralCenters(ctx, rule.centers);
  return { level: lv.level, rule: lv.level === "custom" ? JSON.stringify(rule ?? {}) : null, aud: fileAudOf(lv.level, rule) };
}

// ---------- 品牌 ----------

type BrandLite = { id: string; name: string; logo_key: string | null; bg_color: string | null; bg_color_dark: string | null; art_version: number; /** cat＝分類標籤（杜杜龍 2026-12-20）；沒有＝品牌。 */ kind?: "cat" | null; /** 永久編號、自訂短網址、代表圖示（file_tag_links，杜杜龍 2026-12-21）。 */ no?: number; slug?: string | null; emoji?: string | null };
/**
 * 檔案可以貼的所有標籤＝品牌（brand_logos）＋分類（file_cats，杜杜龍 2026-12-20）。
 * 兩種都存在 file_brands（分類的編號是 c 開頭），所以計數、訂閱、品牌頁、通知全部共用同一套。
 */
export const allBrands = async (db: D1Database): Promise<BrandLite[]> => {
  const [b, c] = await Promise.all([
    db.prepare("SELECT id, name, logo_key, bg_color, bg_color_dark, art_version FROM brand_logos ORDER BY sort_order, created_at").all<BrandLite>(),
    db.prepare("SELECT id, name, logo_key, bg_color, bg_color_dark, art_version, 'cat' AS kind FROM file_cats ORDER BY name").all<BrandLite>().catch(() => ({ results: [] as BrandLite[] })),
  ]);
  const all = [...b.results, ...c.results];
  const links = await tagLinks(db, all.map((x) => x.id));
  return all.map((x) => ({ ...x, ...links.get(x.id) }));
};
type TagLink = { id: string; no: number; slug: string | null; emoji: string | null };
/**
 * 每個標籤的永久編號（/tag/編號，依序自動編號、永遠不變、刪掉的編號不再用）、短網址、代表圖示（杜杜龍 2026-12-21）。
 * 還沒有編號的（新建的品牌、詞庫新同步進來的分類）在這裡自動補上。
 */
export async function tagLinks(db: D1Database, ids: string[]): Promise<Map<string, TagLink>> {
  const read = async () => new Map((await db.prepare("SELECT id, no, slug, emoji FROM file_tag_links").all<TagLink>().catch(() => ({ results: [] as TagLink[] }))).results.map((r) => [r.id, r]));
  let m = await read();
  const miss = ids.filter((id) => !m.has(id));
  if (miss.length) {
    // 一筆一句：每句都用「目前最大編號＋1」，同時有人在補也不會撞號（no 是唯一，撞到就忽略、下次再補）。
    await db.batch(miss.map((id) => db.prepare("INSERT OR IGNORE INTO file_tag_links (id, no) SELECT ?, COALESCE(MAX(no), 0) + 1 FROM file_tag_links").bind(id))).catch(() => undefined);
    m = await read();
  }
  return m;
}
/** /tag/… 的網址找出是哪個標籤：數字＝永久編號，其他＝自訂短網址；/tag/短網址/編號 以編號為準。 */
export async function resolveTagKey(db: D1Database, parts: string[]): Promise<string | null> {
  const clean = parts.map((x) => decodeURIComponent(x).trim().toLowerCase()).filter(Boolean).slice(0, 2);
  const no = clean.find((x) => /^\d{1,9}$/.test(x));
  const row = no
    ? await db.prepare("SELECT id FROM file_tag_links WHERE no = ?").bind(Number(no)).first<{ id: string }>()
    : clean[0] ? await db.prepare("SELECT id FROM file_tag_links WHERE slug = ?").bind(clean[0]).first<{ id: string }>() : null;
  if (!row) return null;
  return (await allBrands(db)).some((b) => b.id === row.id) ? row.id : null;
}
/**
 * 分類標籤和課程的分類詞庫同步（杜杜龍 2026-12-20「有新增新的標籤也會同步顯示」）：詞庫有、這裡還沒有的自動補上。
 * 詞庫改名或刪掉的分類不在這裡刪（已經貼在檔案上的標籤不會不見）；一分鐘內只同步一次。
 */
let catSyncAt = 0;
export async function syncFileCats(db: D1Database, names: string[], force = false): Promise<void> {
  if (!force && Date.now() - catSyncAt < 60_000) return;
  catSyncAt = Date.now();
  const have = new Set((await db.prepare("SELECT name FROM file_cats").all<{ name: string }>().catch(() => ({ results: [] as { name: string }[] }))).results.map((r) => r.name));
  const add = [...new Set(names.map((n) => n.trim().slice(0, 40)).filter((n) => n && !have.has(n)))];
  if (add.length) await db.batch(add.map((n) => db.prepare("INSERT OR IGNORE INTO file_cats (id, name) VALUES (?, ?)").bind(`c${crypto.randomUUID().replace(/-/g, "").slice(0, 9)}`, n)));
}
/**
 * 課程分類改名時，檔案的分類標籤跟著改名（杜杜龍 2026-12-21 回報「事業」改「事業OPP」沒同步）：
 * 同一個標籤（編號、網址、圖示、已貼的檔案都不變）只換名字；新名字已經被自動同步成另一個標籤的話，把它併回來再刪掉。
 */
export async function renameFileCat(db: D1Database, from: string, to: string): Promise<void> {
  const one = (n: string) => db.prepare("SELECT id FROM file_cats WHERE name = ?").bind(n).first<{ id: string }>();
  const [old, dup] = await Promise.all([one(from), one(to)]);
  if (!old || old.id === dup?.id) return;
  await db.batch([
    ...(dup
      ? [
          db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) SELECT item_id, ?, sort_at FROM file_brands WHERE brand_id = ?").bind(old.id, dup.id),
          db.prepare("DELETE FROM file_brands WHERE brand_id = ?").bind(dup.id),
          db.prepare("DELETE FROM file_cats WHERE id = ?").bind(dup.id),
        ]
      : []),
    db.prepare("UPDATE file_cats SET name = ? WHERE id = ?").bind(to, old.id),
  ]);
}
/** 只留真的存在的品牌編號（最多 10 個，保留勾選順序）。 */
export async function cleanBrandIds(db: D1Database, raw: unknown): Promise<string[]> {
  const want = [...new Set((Array.isArray(raw) ? raw : []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 40)))].slice(0, 10);
  if (!want.length) return [];
  const have = new Set((await allBrands(db)).map((b) => b.id));
  return want.filter((x) => have.has(x));
}
/** 換掉一個項目的品牌標籤（沒有品牌＝留一列 brand_id ''＝未分類）。 */
const brandStmts = (db: D1Database, itemId: string, ids: string[], sortAt: string): D1PreparedStatement[] => [
  db.prepare("DELETE FROM file_brands WHERE item_id = ?").bind(itemId),
  ...(ids.length ? ids : [""]).map((b) => db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) VALUES (?, ?, ?)").bind(itemId, b, sortAt)),
];
/** 過期的素材（到期日已過）一律當成「只有管理員」來數（一般會員看不到）。 */
const AUD_NOW = "CASE WHEN m.expire_on != '' AND m.expire_on < ? THEN 'admin' ELSE m.aud END";
/** 每個品牌、每種「誰看得到」各有幾個檔案（整站一份，30 秒內共用；有寫入就清掉）。 */
let countMemo: { at: number; db: D1Database; v: Map<string, Partial<Record<FileAud, number>>> } | null = null;
export const forgetFileCounts = () => void (countMemo = null);
export async function brandCounts(db: D1Database): Promise<Map<string, Partial<Record<FileAud, number>>>> {
  if (countMemo && countMemo.db === db && Date.now() - countMemo.at < 30_000) return countMemo.v;
  const today = todayTw();
  const { results } = await db.prepare(`SELECT b.brand_id AS b, ${AUD_NOW} AS a, COUNT(*) AS n FROM file_brands b JOIN file_meta m ON m.item_id = b.item_id GROUP BY b.brand_id, a`).bind(today).all<{ b: string; a: FileAud; n: number }>();
  const v = new Map<string, Partial<Record<FileAud, number>>>();
  for (const r of results) v.set(r.b, { ...(v.get(r.b) ?? {}), [r.a]: r.n });
  // 個人頻道貼了標籤的檔案也算進標籤磚的數量（杜杜龍 2026-12-21「雲頻道新增標籤，檔案下載頁沒出現」）；
  // 誰看得到照各頻道設定，清單會逐筆把關，這裡先算在「會員」。
  const ch = await db.prepare(`SELECT b.brand_id AS b, COUNT(*) AS n FROM file_brands b JOIN locker_items i ON i.id = b.item_id WHERE i.owner_sub != ? GROUP BY b.brand_id`).bind(FM_OWNER).all<{ b: string; n: number }>();
  for (const r of ch.results) { const o = v.get(r.b) ?? {}; v.set(r.b, { ...o, members: (o.members ?? 0) + r.n }); }
  // 「*」＝全部檔案（一個檔案有兩個品牌也只算一次）。
  const all = await db.prepare(`SELECT ${AUD_NOW} AS a, COUNT(*) AS n FROM file_meta m GROUP BY a`).bind(today).all<{ a: FileAud; n: number }>();
  const chAll = await db.prepare(`SELECT COUNT(DISTINCT b.item_id) AS n FROM file_brands b JOIN locker_items i ON i.id = b.item_id WHERE i.owner_sub != ?`).bind(FM_OWNER).first<{ n: number }>();
  const star: Partial<Record<FileAud, number>> = Object.fromEntries(all.results.map((r) => [r.a, r.n]));
  star.members = (star.members ?? 0) + (chAll?.n ?? 0);
  v.set("*", star);
  countMemo = { at: Date.now(), db, v };
  return v;
}
/** 這個人「照分類」看得到哪幾種（自訂條件的要逐筆看，這裡只算給管理員）。 */
export function audsFor(ctx: Ctx, access: Access): FileAud[] {
  if (access.edit) return ["public", "members", "platinum", "custom", "admin"];
  const out: FileAud[] = ["public"];
  if (ctx.session) out.push("members");
  if (access.tier >= 3) out.push("platinum");
  return out;
}
const toBrand = (b: BrandLite, count: number, subscribed?: boolean): FileBrand => ({ id: b.id, name: b.name, logoUrl: b.logo_key ? brandUrl(b.logo_key, b.art_version) : null, bgColor: b.bg_color, bgColorDark: b.bg_color_dark, count, ...(b.kind === "cat" ? { kind: "cat" as const } : {}), ...(b.no ? { no: b.no } : {}), ...(b.slug ? { slug: b.slug } : {}), ...(b.emoji ? { emoji: b.emoji } : {}), ...(subscribed === undefined ? {} : { subscribed }) });

// ---------- 清單 ----------

export type ListOpts = { /** 來源：course 課程檔案、channel 個人頻道；不給＝全部。 */ src?: "course" | "channel" | null; /** 資料夾編號（只列這一層的檔案）；不給＝不限。 */ folder?: string | null; /** 品牌編號；''＝未分類；null＝全部。 */ brand: string | null; type: FileType | null; q: string; sort: FileSort; cursor: string | null; limit?: number };
/** 內容符合搜尋（四個 ?：圖片辨識的字、文件內文、AI 摘要、逐字稿）。 */
const TEXT_HIT_SQL = `i.ocr_text LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM file_text ft WHERE ft.item_id = i.id AND ft.body LIKE ? ESCAPE '\\') OR EXISTS (SELECT 1 FROM locker_transcripts lt WHERE lt.item_id = i.id AND lt.enabled = 1 AND lt.summary LIKE ? ESCAPE '\\') OR EXISTS (SELECT 1 FROM locker_transcripts lt JOIN locker_transcript_parts lp ON lp.item_id = lt.item_id WHERE lt.item_id = i.id AND lt.enabled = 1 AND lp.text LIKE ? ESCAPE '\\')`;
/** 存文件內文（上傳時瀏覽器讀出來的）：空白收成一格、最多 FM_TEXT_MAX 字；空的＝清掉。 */
export async function saveFileText(db: D1Database, itemId: string, raw: unknown): Promise<number> {
  const body = (typeof raw === "string" ? raw : "").replace(/\s+/g, " ").trim().slice(0, FM_TEXT_MAX);
  if (!body) return (await db.prepare("DELETE FROM file_text WHERE item_id = ?").bind(itemId).run(), 0);
  await db.prepare("INSERT INTO file_text (item_id, body, at) VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET body = excluded.body, at = excluded.at").bind(itemId, body, nowIso()).run();
  return body.length;
}
const likeArg = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
/**
 * 列出檔案：照品牌／分類／搜尋字過濾、排序、翻頁，並且只回這個人看得到的。
 * 「新到舊／舊到新」用時間＋編號當游標（照品牌時直接走 file_brands 的索引，幾萬個檔案翻頁也一樣快）；「名稱／大到小」用位移。
 * 「自訂」條件的檔案要逐筆看條件，所以每輪多撈一些，撈到一頁滿了或沒有了為止。
 */
export async function listFiles(ctx: Ctx, o: ListOpts, access?: Access): Promise<{ rows: FileRow[]; next: string | null; access: Access }> {
  const acc = access ?? (await fmAccess(ctx));
  const limit = Math.max(1, Math.min(200, o.limit ?? FM_PAGE));
  const byBrand = o.brand !== null;
  // 個人頻道的檔案（杜杜龍 2026-12-21）：會員自己頻道裡貼了標籤的檔案也列進來；它們沒有 file_meta，所以用 LEFT JOIN，權限照頻道自己的設定（下面逐筆看）。
  const src = o.folder ? "course" : o.src ?? null;
  const from = byBrand ? "file_brands b JOIN locker_items i ON i.id = b.item_id LEFT JOIN file_meta m ON m.item_id = i.id" : "locker_items i LEFT JOIN file_meta m ON m.item_id = i.id";
  const where: string[] = byBrand ? ["b.brand_id = ?"] : [];
  const args: unknown[] = byBrand ? [o.brand] : [];
  const CH = "(i.owner_sub != ? AND i.id IN (SELECT item_id FROM file_brands WHERE brand_id != ''))";
  if (src === "course") (where.push("i.owner_sub = ?"), args.push(FM_OWNER));
  else if (src === "channel") (where.push(CH), args.push(FM_OWNER));
  else if (!byBrand) (where.push(`(i.owner_sub = ? OR ${CH})`), args.push(FM_OWNER, FM_OWNER));
  else (where.push("(i.owner_sub = ? OR i.owner_sub != ?)"), args.push(FM_OWNER, FM_OWNER));
  where.push("(i.owner_sub != ? OR m.item_id IS NOT NULL)");
  args.push(FM_OWNER);
  if (!acc.edit) where.push(`(i.owner_sub != '${FM_OWNER}' OR m.aud IN (${[...audsFor(ctx, acc), ...(ctx.session ? ["custom"] : [])].map((a) => `'${a}'`).join(", ")}))`);
  if (!acc.edit) (where.push(`(i.owner_sub != '${FM_OWNER}' OR ${LIVE_SQL})`), args.push(todayTw())); // 過期的素材只有管理員看得到
  if (o.folder) (where.push("m.folder_id = ?"), args.push(o.folder));
  if (o.type) (where.push("COALESCE(m.ftype, i.ftype) = ?"), args.push(o.type));
  const q = o.q.trim().slice(0, 60);
  if (q) {
    const l = likeArg(q);
    // 第七批：兩個字以上也找內容——圖片辨識出來的字、文件內文（file_text）、AI 摘要與逐字稿（逐字稿被關掉的不找）。一個字只找檔名／備註／來源（一個字去掃全部內文太慢、結果也太雜）。
    const deep = [...q].length >= FM_SEARCH_TEXT_MIN;
    where.push(`(i.name LIKE ? ESCAPE '\\' OR m.note LIKE ? ESCAPE '\\' OR m.source LIKE ? ESCAPE '\\'${deep ? ` OR ${TEXT_HIT_SQL}` : ""})`);
    args.push(l, l, l, ...(deep ? [l, l, l, l] : []));
  }
  const tcol = byBrand ? "b.sort_at" : "i.created_at";
  const keyset = o.sort === "new" || o.sort === "old";
  const order = o.sort === "new" ? `${tcol} DESC, i.id DESC` : o.sort === "old" ? `${tcol} ASC, i.id ASC` : o.sort === "name" ? "i.name COLLATE NOCASE ASC, i.id ASC" : o.sort === "hot" ? "i.views DESC, i.id ASC" : "i.bytes DESC, i.id ASC";
  let after: { t: string; id: string } | null = null;
  let offset = 0;
  if (o.cursor) {
    const m = /^k:([^|]{1,40})\|([\w-]{1,40})$/.exec(o.cursor);
    if (keyset && m) after = { t: m[1]!, id: m[2]! };
    else if (!keyset && /^o:\d{1,9}$/.test(o.cursor)) offset = Number(o.cursor.slice(2));
  }
  const rows: FileRow[] = [];
  // 個人頻道的檔案：一律照來源頻道的權限（頻道公開程度＋檔案自己的「誰看得到」）判斷，檔案下載頁不放寬（杜杜龍 2026-12-21 最高原則）。
  const chAcc = new Map<string, Access | null>();
  const channelSees = async (r: FileRow): Promise<boolean> => {
    if (!chAcc.has(r.owner_sub)) {
      const lk = await lockerRow(ctx.db, r.owner_sub);
      chAcc.set(r.owner_sub, lk ? ((await accessMany(ctx, [lk])).get(r.owner_sub) ?? null) : null);
    }
    const a = chAcc.get(r.owner_sub);
    return !!a && (a.edit || (a.view && canSeeRow(a, r)));
  };
  let more = true;
  for (let round = 0; round < 6 && rows.length < limit && more; round++) {
    const w = [...where];
    const a = [...args];
    if (after) (w.push(o.sort === "new" ? `(${tcol} < ? OR (${tcol} = ? AND i.id < ?))` : `(${tcol} > ? OR (${tcol} = ? AND i.id > ?))`), a.push(after.t, after.t, after.id));
    const take = Math.min(200, limit * 2);
    const sql = `SELECT ${I_COLS}, COALESCE(m.ftype, i.ftype) AS ftype, COALESCE(m.aud, 'public') AS aud, COALESCE(m.ver, 1) AS ver, COALESCE(m.pages, 0) AS pages, m.folder_id AS fm_folder, m.expire_on, ${tcol} AS sort_t FROM ${from} WHERE ${w.join(" AND ")} ORDER BY ${order} LIMIT ${take}${keyset ? "" : ` OFFSET ${offset}`}`;
    const { results } = await ctx.db.prepare(sql).bind(...a).all<FileRow & { sort_t: string }>();
    more = results.length === take;
    for (const r of results) {
      if (keyset) after = { t: r.sort_t, id: r.id };
      else offset++;
      if (r.owner_sub === FM_OWNER ? acc.edit || canSeeRow(acc, r) : await channelSees(r)) rows.push(r);
      if (rows.length >= limit) {
        more = true; // 這一輪還沒看完的留到下一頁
        break;
      }
    }
  }
  const next = !more ? null : keyset ? (after ? `k:${after.t}|${after.id}` : null) : `o:${offset}`;
  return { rows, next, access: acc };
}
const inMarks = (n: number) => Array.from({ length: n }, () => "?").join(", ");
/** 資料列 → 畫面用的檔案（讀取網址、品牌、被幾個地方引用）。 */
export async function toFileItems(ctx: Ctx, rows: FileRow[], manage = false): Promise<FileItem[]> {
  if (!rows.length) return [];
  const today = todayTw();
  const ids = rows.map((r) => r.id);
  const brands = new Map<string, string[]>();
  const uses = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 80) {
    const ch = ids.slice(i, i + 80);
    const [b, u] = await Promise.all([
      ctx.db.prepare(`SELECT item_id, brand_id FROM file_brands WHERE item_id IN (${inMarks(ch.length)}) AND brand_id != ''`).bind(...ch).all<{ item_id: string; brand_id: string }>(),
      ctx.db.prepare(`SELECT item_id, COUNT(*) AS n FROM file_uses WHERE item_id IN (${inMarks(ch.length)}) GROUP BY item_id`).bind(...ch).all<{ item_id: string; n: number }>(),
    ]);
    for (const r of b.results) brands.set(r.item_id, [...(brands.get(r.item_id) ?? []), r.brand_id]);
    for (const r of u.results) uses.set(r.item_id, r.n);
  }
  // 綠色來源條（杜杜龍 2026-12-21）：課程檔案＝第一個用到它的課程名稱；個人頻道＝頻道主人名字。
  const srcName = new Map<string, string>();
  const chOwners = [...new Set(rows.filter((r) => r.owner_sub !== FM_OWNER).map((r) => r.owner_sub))];
  for (let i = 0; i < ids.length; i += 80) {
    const ch = ids.slice(i, i + 80);
    const { results } = await ctx.db.prepare(`SELECT u.item_id, MIN(c.title) AS t FROM file_uses u JOIN courses c ON c.id = u.course_id WHERE u.item_id IN (${inMarks(ch.length)}) GROUP BY u.item_id`).bind(...ch).all<{ item_id: string; t: string }>();
    for (const r of results) srcName.set(r.item_id, r.t);
  }
  const ownerName = new Map<string, string>();
  for (let i = 0; i < chOwners.length; i += 80) {
    const ch = chOwners.slice(i, i + 80);
    for (const r of (await ctx.db.prepare(`SELECT owner_sub, owner_name FROM lockers WHERE owner_sub IN (${inMarks(ch.length)})`).bind(...ch).all<{ owner_sub: string; owner_name: string }>()).results) ownerName.set(r.owner_sub, r.owner_name);
  }
  return Promise.all(rows.map(async (r) => ({ ...(await toItem(ctx.env, r)), src: (r.owner_sub === FM_OWNER ? "course" : "channel") as FileSrc, srcName: r.owner_sub === FM_OWNER ? srcName.get(r.id) ?? FM_NAME : `頻道${ownerName.get(r.owner_sub) || "會員"}`, aud: r.aud, ftype: r.ftype, ver: r.ver, pages: r.pages, brandIds: brands.get(r.id) ?? [], uses: uses.get(r.id) ?? 0, folderId: r.fm_folder ?? "", ...(manage && r.expire_on ? { expireOn: r.expire_on, expired: isExpired(r.expire_on, today) } : {}) })));
}

/** 檔案總管首頁：品牌磚（每個品牌這個人看得到幾個）、最近上傳、管理員的統計。 */
export async function fileHome(ctx: Ctx): Promise<FileHome> {
  const access = await fmAccess(ctx);
  const me = ctx.session?.sub ?? "";
  const [brands, counts, subs, recent] = await Promise.all([
    allBrands(ctx.db),
    brandCounts(ctx.db),
    me ? ctx.db.prepare("SELECT brand_id FROM brand_subs WHERE member_sub = ?").bind(me).all<{ brand_id: string }>() : null,
    listFiles(ctx, { brand: null, type: null, q: "", sort: "new", cursor: null, limit: 12 }, access),
  ]);
  // 數量一律是總數，所有人看到的都一樣，不管自己能不能打開（杜杜龍 2026-12-21）。
  const countOf = (id: string) => Object.values(counts.get(id) ?? {}).reduce((n, x) => n + (x ?? 0), 0);
  const on = new Set((subs?.results ?? []).map((r) => r.brand_id));
  const stats = access.edit
    ? await ctx.db
        .prepare("SELECT (SELECT COUNT(*) FROM file_meta) AS files, (SELECT COALESCE(SUM(bytes), 0) FROM file_blobs) AS bytes, (SELECT COALESCE(SUM(bytes), 0) FROM file_scan WHERE status = 'dup') AS saved, (SELECT COUNT(*) FROM file_trash WHERE owner_sub = 'fm-library') AS trash")
        .first<{ files: number; bytes: number; saved: number; trash: number }>()
    : null;
  return { total: countOf("*"), can: { manage: access.edit }, brands: brands.map((b) => toBrand(b, countOf(b.id), me ? on.has(b.id) : undefined)), unfiled: access.edit ? countOf("") : 0, recent: await toFileItems(ctx, recent.rows, access.edit), folders: [], ...(stats ? { stats } : {}), maxMb: FM_FILE_MAX_MB };
}
/** 後台「檔案標籤圖示與網址」：全部品牌＋全部分類（沒被任何檔案用到的也列，杜杜龍 2026-12-21）。 */
export async function tagLinkRows(db: D1Database): Promise<FileTagLinks> {
  const [brands, counts] = await Promise.all([allBrands(db), brandCounts(db)]);
  const row = (b: BrandLite) => toBrand(b, Object.values(counts.get(b.id) ?? {}).reduce((n, x) => n + (x ?? 0), 0));
  return { brands: brands.filter((b) => b.kind !== "cat").map(row), cats: brands.filter((b) => b.kind === "cat").map(row) };
}
/** 改一個標籤的短網址與圖示。短網址空白＝不用短網址；和別的標籤撞名會說是哪一個。 */
export async function saveTagLink(db: D1Database, id: string, body: { slug?: unknown; emoji?: unknown }): Promise<FileBrand> {
  const brands = await allBrands(db);
  const b = brands.find((x) => x.id === id) ?? fail(404, "not_found", "找不到這個標籤");
  const next = { slug: b.slug ?? null, emoji: b.emoji ?? null };
  if (body.slug !== undefined) {
    const v = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    if (v && !TAG_SLUG_RE.test(v)) fail(400, "invalid_slug", "短網址請用英文小寫開頭，2～30 個英文小寫、數字或減號（例：opp）");
    const other = v ? brands.find((x) => x.id !== id && x.slug === v) : null;
    if (other) fail(409, "slug_taken", `短網址「${v}」已經給「${other.name}」用了`);
    next.slug = v || null;
  }
  if (body.emoji !== undefined) {
    const raw = typeof body.emoji === "string" ? body.emoji.trim() : "";
    const e = cleanEmoji(raw);
    if (raw && !e) fail(400, "invalid_emoji", "圖示只能放 emoji（不能有文字、數字、英文）");
    next.emoji = e || null;
  }
  await db.prepare("UPDATE file_tag_links SET slug = ?, emoji = ? WHERE id = ?").bind(next.slug, next.emoji, id).run();
  return toBrand({ ...b, ...next }, 0);
}
/** 單一品牌（給品牌頁的標題、訂閱鈕）。 */
export async function brandInfo(ctx: Ctx, id: string, access: Access): Promise<FileBrand | null> {
  const b = (await allBrands(ctx.db)).find((x) => x.id === id);
  if (!b) return null;
  const me = ctx.session?.sub ?? "";
  const [counts, sub] = await Promise.all([brandCounts(ctx.db), me ? ctx.db.prepare("SELECT 1 AS x FROM brand_subs WHERE brand_id = ? AND member_sub = ?").bind(id, me).first() : null]);
  return toBrand(b, Object.values(counts.get(id) ?? {}).reduce((n, x) => n + (x ?? 0), 0), me ? !!sub : undefined);
}

// ---------- 新增項目 ----------

export type NewFileItem = { blob: BlobRow; name: string; mime: string; by: { sub: string; name: string }; brands: string[]; level: string; rule: string | null; aud: FileAud; width?: number; height?: number; durationSec?: number; pages?: number; note?: string; source?: string; /** 已經通知過（盤點舊檔進來的不通知訂閱者）。 */ told?: boolean; /** 放進哪個資料夾。 */ folder?: string };
const int = (v: unknown, max = 1_000_000) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
/**
 * 新增一個項目，檔案本體指向底層檔案庫的那一份。用一句「這份內容還在才新增」的 SQL，避免剛好同時被清掉。
 * 回傳新項目的編號；那份內容剛好不在了回 null（呼叫端改成重新上傳）。
 */
export async function createFileItem(db: D1Database, o: NewFileItem): Promise<string | null> {
  const id = lockerId();
  const at = nowIso();
  const name = cleanName(o.name) || "未命名";
  const mime = o.mime || o.blob.mime || "application/octet-stream";
  const kind = lockerKindOf(mime, name);
  const res = await db
    .prepare(
      `INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, bytes_before, width, height, duration_sec, compress, source, created_by, created_name, content_hash, blob_hash, level, level_rule, level_pending, channel_told, stamp_status, created_at)
       SELECT ?1, ?2, '', ?3, ?4, b.r2_key, b.thumb_key, ?5, b.bytes, b.bytes, ?6, ?7, ?8, '', 'upload', ?9, ?10, b.hash, b.hash, ?11, ?12, 0, 1, 'skip', ?13 FROM file_blobs b WHERE b.hash = ?14`,
    )
    .bind(id, FM_OWNER, kind, name, mime, int(o.width, 100000), int(o.height, 100000), int(o.durationSec, 172800), o.by.sub, o.by.name.slice(0, 50), o.level, o.rule, at, o.blob.hash)
    .run();
  if (!res.meta?.changes) return null;
  await db.batch([
    db.prepare("INSERT INTO file_meta (item_id, ftype, aud, pages, note, source, told, ver_by, ver_name, ver_at, folder_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, fileTypeOf(name, mime), o.aud, int(o.pages, 100000), (o.note ?? "").slice(0, FM_NOTE_MAX), (o.source ?? "").slice(0, 200), o.told ? 1 : 0, o.by.sub, o.by.name.slice(0, 50), at, o.folder ?? ""),
    ...brandStmts(db, id, o.brands, at),
  ]);
  forgetFileCounts();
  if (!o.told) await logFiles(db, o.by, [{ itemId: id, name, action: "upload", detail: AUD_TXT[o.aud].title }]); // 舊檔盤點收進來的（told）不記，量太大
  return id;
}

// ---------- 上傳：指紋比對＋分段續傳 ----------

type UploadRow = { id: string; hash: string; r2_key: string; upload_id: string; size: number; chunk: number; mime: string; by_sub: string };
export type UploadMeta = { name: string; mime: string; brands: string[]; level: string; rule: string | null; aud: FileAud; width?: number; height?: number; durationSec?: number; pages?: number; note?: string; source?: string; /** 換新版：要換掉的那個項目。 */ replace?: string; /** 放進哪個資料夾。 */ folder?: string };
/**
 * 開始上傳：先用瀏覽器算好的內容指紋比對——
 * 1. 檔案總管已經有這個檔案 → 不再存一份，把這次勾的品牌加上去（dup）。
 * 2. 在回收桶裡 → 直接還原（restored）。
 * 3. 底層檔案庫有這份內容（例如別的地方存過）→ 直接建立項目，不用上傳（instant）。
 * 4. 都沒有 → 開一個分段上傳；同一個人之前傳到一半的，回報已經傳完哪幾段，接著傳（upload）。
 */
export async function startFileUpload(ctx: Ctx, s: Session, hash: string, size: number, meta: UploadMeta): Promise<FileUploadStart> {
  const bucket = ctx.env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  if (!isHash(hash) || !(size > 0)) fail(400, "invalid_upload", "上傳參數不正確");
  if (size > FM_FILE_MAX_MB * MB) fail(413, "too_large", `檔案超過單檔上限 ${FM_FILE_MAX_MB >= 1024 ? `${Math.round(FM_FILE_MAX_MB / 1024)}GB` : `${FM_FILE_MAX_MB}MB`}`);
  if (isAudioFile(meta.name, meta.mime)) fail(400, "no_audio", FM_NO_AUDIO_MSG);
  const db = ctx.db;
  if (meta.replace) {
    const cur = (await fileRow(db, meta.replace)) ?? fail(404, "not_found", "找不到要更換的檔案");
    if (cur.blob_hash === hash) return { state: "same", id: cur.id };
  } else {
    const live = await db.prepare("SELECT id, name, created_at FROM locker_items WHERE owner_sub = ? AND blob_hash = ? LIMIT 1").bind(FM_OWNER, hash).first<{ id: string; name: string; created_at: string }>();
    if (live) {
      const had = new Set((await db.prepare("SELECT brand_id FROM file_brands WHERE item_id = ?").bind(live.id).all<{ brand_id: string }>()).results.map((r) => r.brand_id));
      const add = meta.brands.filter((b) => !had.has(b));
      if (add.length) {
        await db.batch([db.prepare("DELETE FROM file_brands WHERE item_id = ? AND brand_id = ''").bind(live.id), ...add.map((b) => db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) VALUES (?, ?, ?)").bind(live.id, b, live.created_at))]);
        forgetFileCounts();
      }
      return { state: "dup", id: live.id, name: live.name, added: add };
    }
    const trashed = await db.prepare("SELECT item_id, name FROM file_trash WHERE blob_hash = ? AND owner_sub = 'fm-library' ORDER BY deleted_at DESC LIMIT 1").bind(hash).first<{ item_id: string; name: string }>();
    if (trashed && (await restoreFiles(db, [trashed.item_id]))) return { state: "restored", id: trashed.item_id, name: trashed.name };
  }
  const blob = await blobRow(db, hash);
  if (blob) {
    const id = await finishWithBlob(ctx, s, blob, meta);
    if (id) return { state: "instant", id };
  }
  // 之前傳到一半的接著傳；大小對不上（不是同一個檔案）就作廢重來。
  const old = await db.prepare("SELECT * FROM file_uploads WHERE hash = ? AND by_sub = ?").bind(hash, s.sub).first<UploadRow>();
  if (old && old.size === size) {
    const done = (await db.prepare("SELECT part FROM file_upload_parts WHERE upload_id = ? ORDER BY part").bind(old.id).all<{ part: number }>()).results.map((r) => r.part);
    return { state: "upload", uploadId: old.id, chunkBytes: old.chunk, done };
  }
  if (old) await dropUpload(ctx.env, db, old);
  const key = blobKey(hash);
  const mime = meta.mime || "application/octet-stream";
  const up = await bucket.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
  const id = lockerId(16);
  await db.prepare("INSERT INTO file_uploads (id, hash, r2_key, upload_id, size, chunk, mime, by_sub) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, hash, key, up.uploadId, size, FM_CHUNK_MB * MB, mime, s.sub).run();
  return { state: "upload", uploadId: id, chunkBytes: FM_CHUNK_MB * MB, done: [] };
}
async function dropUpload(env: Env, db: D1Database, u: UploadRow): Promise<void> {
  await env.MEDIA?.resumeMultipartUpload(u.r2_key, u.upload_id).abort().catch(() => undefined);
  await db.batch([db.prepare("DELETE FROM file_upload_parts WHERE upload_id = ?").bind(u.id), db.prepare("DELETE FROM file_uploads WHERE id = ?").bind(u.id)]);
}
const myUpload = async (db: D1Database, s: Session, id: string): Promise<UploadRow> => (await db.prepare("SELECT * FROM file_uploads WHERE id = ? AND by_sub = ?").bind(id, s.sub).first<UploadRow>()) ?? fail(404, "upload_gone", "這次上傳已經失效，請重新選一次檔案");
/** 上傳一段（每段傳完就記下來，斷線後可以接著傳）。 */
export async function putFilePart(ctx: Ctx, s: Session, uploadId: string, part: number, data: ArrayBuffer): Promise<{ part: number }> {
  const bucket = ctx.env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  const u = await myUpload(ctx.db, s, uploadId);
  const total = Math.ceil(u.size / u.chunk);
  if (!Number.isInteger(part) || part < 1 || part > total || data.byteLength > u.chunk || !data.byteLength) fail(400, "invalid_upload", "上傳參數不正確");
  const done = await bucket.resumeMultipartUpload(u.r2_key, u.upload_id).uploadPart(part, data);
  await ctx.db.prepare("INSERT OR REPLACE INTO file_upload_parts (upload_id, part, etag) VALUES (?, ?, ?)").bind(u.id, part, done.etag).run();
  return { part };
}
/**
 * 完成上傳：合併各段 → **伺服器自己再算一次指紋**（和瀏覽器算的不一樣就整個作廢，不會把錯的內容登記成那個指紋）→ 登記進底層檔案庫 → 建立項目（或換新版）。
 * 合併前如果這份內容已經被別人先傳好了，就放棄這次的分段、直接用那一份（不會蓋掉已經確認過的檔案）。
 */
export async function finishFileUpload(ctx: Ctx, s: Session, uploadId: string, meta: UploadMeta): Promise<{ id: string; replaced?: boolean }> {
  const bucket = ctx.env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  const db = ctx.db;
  const u = await myUpload(db, s, uploadId);
  let blob = await blobRow(db, u.hash);
  if (blob) await dropUpload(ctx.env, db, u);
  else {
    const parts = (await db.prepare("SELECT part, etag FROM file_upload_parts WHERE upload_id = ? ORDER BY part").bind(u.id).all<{ part: number; etag: string }>()).results;
    const total = Math.ceil(u.size / u.chunk);
    if (parts.length !== total) fail(400, "upload_incomplete", `還有 ${total - parts.length} 段沒傳完，請再按一次上傳接著傳`);
    await bucket.resumeMultipartUpload(u.r2_key, u.upload_id).complete(parts.map((p) => ({ partNumber: p.part, etag: p.etag })));
    const got = await hashOfObject(bucket, u.r2_key);
    if (!got || got.hash !== u.hash || got.bytes !== u.size) {
      // 內容和指紋對不上：這次作廢（剛好別人已經登記好同一份的話，不可以刪到他的檔案）。
      if (!(await blobRow(db, u.hash))) await bucket.delete(u.r2_key).catch(() => undefined);
      await db.batch([db.prepare("DELETE FROM file_upload_parts WHERE upload_id = ?").bind(u.id), db.prepare("DELETE FROM file_uploads WHERE id = ?").bind(u.id)]);
      return fail(400, "hash_mismatch", "上傳的內容和原本的檔案不一樣（可能傳輸中出錯），請重新上傳一次");
    }
    await addBlob(db, { hash: u.hash, r2Key: u.r2_key, bytes: got.bytes, mime: u.mime, by: s.sub });
    await db.batch([db.prepare("DELETE FROM file_upload_parts WHERE upload_id = ?").bind(u.id), db.prepare("DELETE FROM file_uploads WHERE id = ?").bind(u.id)]);
    blob = (await blobRow(db, u.hash)) ?? fail(500, "blob_missing", "存檔沒有成功，請再試一次");
    // 照片：伺服器順手做一張小縮圖（做不出來就等畫面補傳）。
    if (/^image\//.test(u.mime) && got.bytes <= 12 * MB && !blob.thumb_key) {
      const data = await bucket.get(u.r2_key).then((o) => (o ? new Response(o.body).arrayBuffer() : null)).catch(() => null);
      const thumb = data ? await lockerThumbOf(ctx.env, data).catch(() => null) : null;
      if (thumb) blob = { ...blob, thumb_key: await setBlobThumb(ctx.env, db, blob.hash, thumb) };
    }
  }
  const id = (await finishWithBlob(ctx, s, blob, meta)) ?? fail(500, "blob_missing", "存檔沒有成功，請再試一次");
  return { id, ...(meta.replace ? { replaced: true } : {}) };
}
/** 內容已經在底層檔案庫了：建立項目，或換掉指定項目的內容（換新版）。 */
async function finishWithBlob(ctx: Ctx, s: Session, blob: BlobRow, meta: UploadMeta): Promise<string | null> {
  if (meta.replace) {
    const cur = (await fileRow(ctx.db, meta.replace)) ?? fail(404, "not_found", "找不到要更換的檔案");
    await replaceVersion(ctx.env, ctx.db, cur, blob, meta, { sub: s.sub, name: s.name });
    return cur.id;
  }
  return createFileItem(ctx.db, { blob, name: meta.name, mime: meta.mime, by: { sub: s.sub, name: s.name }, brands: meta.brands, level: meta.level, rule: meta.rule, aud: meta.aud, width: meta.width, height: meta.height, durationSec: meta.durationSec, pages: meta.pages, note: meta.note, source: meta.source , folder: meta.folder });
}
/** 新增連結（YouTube、網頁）：不佔空間，同一個網址只存一次。 */
export async function addFileLink(ctx: Ctx, s: Session, url: string, name: string, meta: Pick<UploadMeta, "brands" | "level" | "rule" | "aud" | "folder">): Promise<string> {
  const id = (await addLockerLink(ctx.db, { owner: FM_OWNER, by: { sub: s.sub, name: s.name }, source: "upload", url, name, level: meta.level as never })) ?? fail(500, "save_failed", "沒有存成功，請再試一次");
  const it = (await fileRow(ctx.db, id))!;
  const at = nowIso();
  // 分類由 addLockerLink 用兩邊共用的規則寫好（core/item-type.ts）；file_meta.ftype 跟著抄一份給清單篩選。
  await ctx.db.batch([
    ctx.db.prepare("UPDATE locker_items SET level_rule = ?, channel_told = 1, stamp_status = 'skip' WHERE id = ?").bind(meta.rule, id),
    ctx.db.prepare("INSERT INTO file_meta (item_id, ftype, aud, ver_by, ver_name, ver_at, folder_id) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, itemTypeOf(it), meta.aud, s.sub, s.name.slice(0, 50), at, meta.folder ?? ""),
    ...brandStmts(ctx.db, id, meta.brands, it.created_at),
  ]);
  forgetFileCounts();
  await logFiles(ctx.db, s, [{ itemId: id, name: it.name, action: "link", detail: AUD_TXT[meta.aud].title }]);
  return id;
}

// ---------- 修改 ----------

/** 改名稱、品牌、誰看得到、備註、來源（給了哪幾項就改哪幾項）。 */
export async function updateFileItem(ctx: Ctx, it: ItemRow, b: { ftype?: unknown; name?: unknown; brands?: unknown; aud?: unknown; rule?: unknown; note?: unknown; source?: unknown; pages?: unknown; durationSec?: unknown }): Promise<void> {
  const db = ctx.db;
  const stmts: D1PreparedStatement[] = [];
  const logs: LogEntry[] = [];
  const log = (action: LogEntry["action"], detail = "") => logs.push({ itemId: it.id, name: it.name, action, detail });
  if (b.name !== undefined) {
    const name = cleanName(typeof b.name === "string" ? b.name : "");
    if (!name) fail(400, "invalid_request", "請輸入名稱");
    stmts.push(db.prepare("UPDATE locker_items SET name = ? WHERE id = ?").bind(name, it.id));
    stmts.push(db.prepare("UPDATE file_meta SET ftype = ? WHERE item_id = ? AND ? != 'link'").bind(fileTypeOf(name, it.mime), it.id, it.kind));
    if (name !== it.name) log("rename", `改成「${name}」`);
  }
  if (b.aud !== undefined) {
    const lv = await levelFromBody(ctx, b.aud, b.rule);
    stmts.push(db.prepare("UPDATE locker_items SET level = ?, level_rule = ?, level_pending = 0 WHERE id = ?").bind(lv.level, lv.rule, it.id));
    stmts.push(db.prepare("UPDATE file_meta SET aud = ? WHERE item_id = ?").bind(lv.aud, it.id));
    log("aud", `改成「${AUD_TXT[lv.aud].title}」`);
  }
  // 連結的類型可以手動改（杜杜龍 2026-12-19）；"auto"＝交還給系統自動判斷。檔案的類型跟著副檔名，不能改。
  if (b.ftype !== undefined) {
    const m = manualTypeStmts(db, it, b.ftype); // 兩邊共用（core/item-type.ts）
    stmts.push(...m.stmts);
    log("ftype", m.text);
  }
  if (b.brands !== undefined) {
    const ids = await cleanBrandIds(db, b.brands);
    stmts.push(...brandStmts(db, it.id, ids, it.created_at));
    const names = new Map((await allBrands(db)).map((x) => [x.id, x.name]));
    log("brands", ids.map((x) => names.get(x) ?? x).join("、") || "未分類");
  }
  if (b.note !== undefined) log("note");
  if (b.source !== undefined) log("source");
  if (b.note !== undefined) stmts.push(db.prepare("UPDATE file_meta SET note = ? WHERE item_id = ?").bind(String(b.note ?? "").trim().slice(0, FM_NOTE_MAX), it.id));
  if (b.source !== undefined) stmts.push(db.prepare("UPDATE file_meta SET source = ? WHERE item_id = ?").bind(String(b.source ?? "").trim().slice(0, 200), it.id));
  if (b.pages !== undefined) stmts.push(db.prepare("UPDATE file_meta SET pages = ? WHERE item_id = ? AND pages = 0").bind(int(b.pages, 100000), it.id));
  if (typeof b.durationSec === "number" && b.durationSec > 0) stmts.push(db.prepare("UPDATE locker_items SET duration_sec = ? WHERE id = ? AND duration_sec = 0").bind(int(b.durationSec, 172800), it.id));
  if (!stmts.length) return;
  stmts.push(db.prepare("UPDATE file_meta SET updated_at = ? WHERE item_id = ?").bind(nowIso(), it.id));
  await db.batch(stmts);
  forgetFileCounts();
  await logFiles(db, ctx.session, logs);
}
/** 整批加上／拿掉品牌，或整批改誰看得到。（到期日功能杜杜龍 2026-12-19 移除） */
export async function batchUpdateFiles(ctx: Ctx, ids: string[], b: { addBrands?: unknown; removeBrands?: unknown; aud?: unknown; rule?: unknown }): Promise<number> {
  const db = ctx.db;
  const list = ids.slice(0, FM_BATCH_MAX);
  if (!list.length) return 0;
  const { results } = await db.prepare(`SELECT id, created_at, name FROM locker_items WHERE owner_sub = ? AND id IN (${inMarks(list.length)})`).bind(FM_OWNER, ...list).all<{ id: string; created_at: string; name: string }>();
  const add = await cleanBrandIds(db, b.addBrands);
  const bnames = new Map((await allBrands(db)).map((x) => [x.id, x.name]));
  const logs: LogEntry[] = [];
  const drop = (Array.isArray(b.removeBrands) ? b.removeBrands : []).filter((x): x is string => typeof x === "string").slice(0, 20);
  const lv = b.aud !== undefined ? await levelFromBody(ctx, b.aud, b.rule) : null;
  const stmts: D1PreparedStatement[] = [];
  for (const r of results) {
    for (const x of drop) stmts.push(db.prepare("DELETE FROM file_brands WHERE item_id = ? AND brand_id = ?").bind(r.id, x));
    for (const x of add) stmts.push(db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) VALUES (?, ?, ?)").bind(r.id, x, r.created_at));
    if (add.length) stmts.push(db.prepare("DELETE FROM file_brands WHERE item_id = ? AND brand_id = ''").bind(r.id));
    // 拿到一個品牌都不剩＝回到未分類。
    if (drop.length) stmts.push(db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) SELECT ?1, '', ?2 WHERE NOT EXISTS (SELECT 1 FROM file_brands WHERE item_id = ?1)").bind(r.id, r.created_at));
    if (lv) {
      stmts.push(db.prepare("UPDATE locker_items SET level = ?, level_rule = ?, level_pending = 0 WHERE id = ?").bind(lv.level, lv.rule, r.id));
      stmts.push(db.prepare("UPDATE file_meta SET aud = ? WHERE item_id = ?").bind(lv.aud, r.id));
      logs.push({ itemId: r.id, name: r.name, action: "aud", detail: `改成「${AUD_TXT[lv.aud].title}」` });
    }
    if (add.length || drop.length) logs.push({ itemId: r.id, name: r.name, action: "brands", detail: [add.length ? `加上 ${add.map((x) => bnames.get(x) ?? x).join("、")}` : "", drop.length ? `拿掉 ${drop.map((x) => bnames.get(x) ?? x).join("、")}` : ""].filter(Boolean).join("；") });
  }
  for (let i = 0; i < stmts.length; i += 60) await db.batch(stmts.slice(i, i + 60));
  forgetFileCounts();
  await logFiles(db, ctx.session, logs);
  return results.length;
}

// ---------- 版本 ----------

/** 換新版：目前這一版搬進版本紀錄，項目改指向新的內容（編號、分享網址、留言、讚、逐字稿、品牌、誰看得到都不變）；舊版最多留 FM_KEEP_VERSIONS 版。 */
export async function replaceVersion(env: Env, db: D1Database, cur: ItemRow, blob: BlobRow, info: { name?: string; mime?: string; width?: number; height?: number; durationSec?: number; pages?: number }, by: { sub: string; name: string }): Promise<void> {
  if (cur.kind === "link" || !cur.blob_hash) fail(400, "invalid_request", "這個項目不能換新版");
  const meta = (await metaRow(db, cur.id)) ?? fail(404, "not_found", "找不到這個檔案");
  // 檔名：保留原本的名稱，副檔名跟著新檔案（檔案類型靠副檔名判斷怎麼打開）。
  const ext = /\.[A-Za-z0-9]{1,8}$/.exec(cleanName(info.name ?? ""))?.[0] ?? "";
  const name = ext ? `${cur.name.replace(/\.[A-Za-z0-9]{1,8}$/, "")}${ext}` : cur.name;
  const mime = info.mime || blob.mime || cur.mime;
  const at = nowIso();
  await db.batch([
    db
      .prepare("INSERT INTO file_versions (id, item_id, ver, blob_hash, name, mime, bytes, width, height, duration_sec, pages, by_sub, by_name, uploaded_at, replaced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(lockerId(14), cur.id, meta.ver, cur.blob_hash, cur.name, cur.mime, cur.bytes, cur.width, cur.height, cur.duration_sec, meta.pages, meta.ver_by ?? cur.created_by ?? null, meta.ver_name || cur.created_name || "", meta.ver_at ?? cur.created_at, at),
    db
      .prepare("UPDATE locker_items SET kind = ?, name = ?, r2_key = ?, thumb_key = ?, mime = ?, bytes = ?, bytes_before = ?, width = ?, height = ?, duration_sec = ?, content_hash = ?, blob_hash = ?, ocr_text = '', body = '', dtext = 0, dtext_pages = 0 WHERE id = ?")
      .bind(lockerKindOf(mime, name), name, blob.r2_key, blob.thumb_key, mime, blob.bytes, blob.bytes, int(info.width, 100000), int(info.height, 100000), int(info.durationSec, 172800), blob.hash, blob.hash, cur.id),
    db.prepare("UPDATE file_meta SET ver = ver + 1, pages = ?, ftype = ?, ver_by = ?, ver_name = ?, ver_at = ?, updated_at = ? WHERE item_id = ?").bind(int(info.pages, 100000), fileTypeOf(name, mime), by.sub, by.name.slice(0, 50), at, at, cur.id),
  ]);
  // 太舊的版本清掉（放掉它佔的內容；沒有別人在用才會真的刪檔）。
  const old = (await db.prepare("SELECT id, blob_hash FROM file_versions WHERE item_id = ? ORDER BY ver DESC LIMIT 50 OFFSET ?").bind(cur.id, FM_KEEP_VERSIONS).all<{ id: string; blob_hash: string }>()).results;
  for (const v of old) {
    await db.prepare("DELETE FROM file_versions WHERE id = ?").bind(v.id).run();
    await releaseBlob(env, db, v.blob_hash);
  }
  await logFiles(db, by, [{ itemId: cur.id, name, action: "version", detail: `第 ${meta.ver + 1} 版` }]);
}
/** 回復成某一個舊版：等於用那一版的內容再「換新版」一次（版本號往上加，現在這一版也會留在紀錄裡）。 */
export async function restoreVersion(env: Env, db: D1Database, cur: ItemRow, versionId: string, by: { sub: string; name: string }): Promise<void> {
  const v = (await db.prepare("SELECT * FROM file_versions WHERE id = ? AND item_id = ?").bind(versionId, cur.id).first<{ id: string; blob_hash: string; name: string; mime: string; width: number; height: number; duration_sec: number; pages: number }>()) ?? fail(404, "not_found", "找不到這個舊版，可能已經被清掉");
  const blob = (await blobRow(db, v.blob_hash)) ?? fail(404, "not_found", "這個舊版的檔案已經不在了");
  // 先把這一列拿掉（內容馬上會被項目接手，不會被當成沒人用）；順序＝先換、再刪紀錄。
  await replaceVersion(env, db, cur, blob, { name: v.name, mime: v.mime, width: v.width, height: v.height, durationSec: v.duration_sec, pages: v.pages }, by);
  await db.prepare("DELETE FROM file_versions WHERE id = ?").bind(v.id).run();
  await logFiles(db, by, [{ itemId: cur.id, name: cur.name, action: "revert", detail: `用回「${v.name}」那一版` }]);
}

// ---------- 回收桶 ----------

/**
 * 丟進回收桶：整列搬到 file_trash（30 天內可還原；編號、留言、讚、逐字稿都還在）。回傳丟了幾個。
 * 共用回收桶（杜杜龍 2026-12-20 檔案儲存統一第六項）：檔案下載（owner＝FM_OWNER）和會員的 LINE 雲頻道（owner＝會員）用同一個回收桶，
 * file_trash.owner_sub 分開記是誰的；會員只看得到、救得回自己的。
 */
export async function trashFiles(db: D1Database, ids: string[], by: { sub: string; name: string }, owner: string = FM_OWNER): Promise<number> {
  let n = 0;
  const logs: LogEntry[] = [];
  const purgeAt = new Date(Date.now() + FM_TRASH_DAYS * 86400_000).toISOString();
  for (const id of ids.slice(0, FM_BATCH_MAX)) {
    const row = await db.prepare("SELECT * FROM locker_items WHERE id = ? AND owner_sub = ?").bind(id, owner).first<Record<string, unknown>>();
    if (!row) continue;
    const meta = (await db.prepare("SELECT * FROM file_meta WHERE item_id = ?").bind(id).first<Record<string, unknown>>()) ?? {};
    const brands = (await db.prepare("SELECT brand_id FROM file_brands WHERE item_id = ? AND brand_id != ''").bind(id).all<{ brand_id: string }>()).results.map((r) => r.brand_id);
    await db.batch([
      db.prepare("INSERT OR REPLACE INTO file_trash (item_id, row, meta, brands, blob_hash, name, bytes, by_sub, by_name, purge_at, owner_sub) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, JSON.stringify(row), JSON.stringify(meta), brands.join(","), (row.blob_hash as string | null) ?? null, String(row.name ?? ""), Number(row.bytes) || 0, by.sub, by.name.slice(0, 50), purgeAt, owner),
      db.prepare("DELETE FROM locker_items WHERE id = ?").bind(id),
      db.prepare("DELETE FROM file_meta WHERE item_id = ?").bind(id),
      db.prepare("DELETE FROM file_brands WHERE item_id = ?").bind(id),
    ]);
    logs.push({ itemId: id, name: String(row.name ?? ""), action: "trash" });
    n++;
  }
  if (n && owner === FM_OWNER) (forgetFileCounts(), await logFiles(db, by, logs));
  return n;
}
const colsMemo = new Map<string, Promise<Set<string>>>();
/** 資料表現在有哪些欄位（還原時只放回現在還有的欄位；之後資料表多了欄位也不會壞）。 */
const colsOf = (db: D1Database, table: "locker_items" | "file_meta"): Promise<Set<string>> => db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>().then((r) => new Set(r.results.map((x) => x.name)));
function insertOf(db: D1Database, table: "locker_items" | "file_meta", row: Record<string, unknown>, cols: Set<string>): D1PreparedStatement | null {
  const keys = Object.keys(row).filter((k) => cols.has(k));
  if (!keys.length) return null;
  return db.prepare(`INSERT OR IGNORE INTO ${table} (${keys.join(", ")}) VALUES (${inMarks(keys.length)})`).bind(...keys.map((k) => row[k] ?? null));
}
/** 從回收桶還原（回傳還原了幾個；只還原 owner 自己的）。原本的資料夾已經刪掉的，放回最上層。 */
export async function restoreFiles(db: D1Database, ids: string[], by?: LogBy, owner: string = FM_OWNER): Promise<number> {
  let n = 0;
  const logs: LogEntry[] = [];
  void colsMemo;
  const [itemCols, metaCols] = await Promise.all([colsOf(db, "locker_items"), colsOf(db, "file_meta")]);
  for (const id of ids.slice(0, FM_BATCH_MAX)) {
    const t = await db.prepare("SELECT row, meta, brands FROM file_trash WHERE item_id = ? AND owner_sub = ?").bind(id, owner).first<{ row: string; meta: string; brands: string }>();
    if (!t) continue;
    let row: Record<string, unknown>, meta: Record<string, unknown>;
    try {
      row = JSON.parse(t.row) as Record<string, unknown>;
      meta = JSON.parse(t.meta) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (row.folder_id && !(await db.prepare("SELECT 1 FROM locker_folders WHERE id = ? AND owner_sub = ?").bind(row.folder_id, owner).first().catch(() => null))) row.folder_id = "";
    const a = insertOf(db, "locker_items", row, itemCols);
    if (!a) continue;
    const b = Object.keys(meta).length || owner === FM_OWNER ? insertOf(db, "file_meta", { ...meta, item_id: id }, metaCols) : null;
    await db.batch([a, ...(b ? [b] : []), ...brandStmts(db, id, t.brands ? t.brands.split(",") : [], String(row.created_at ?? nowIso())), db.prepare("DELETE FROM file_trash WHERE item_id = ?").bind(id)]);
    logs.push({ itemId: id, name: String(row.name ?? ""), action: "restore" });
    n++;
  }
  if (n && owner === FM_OWNER) (forgetFileCounts(), await logFiles(db, by, logs));
  return n;
}
/** 永久刪除回收桶裡的項目：連同留言、讚、逐字稿、舊版一起清掉；檔案本體沒有別人在用才真的刪。 */
export async function purgeTrash(env: Env, db: D1Database, ids: string[], by?: LogBy, owner?: string): Promise<number> {
  let n = 0;
  const logs: LogEntry[] = [];
  const nameOf = (row: string) => {
    try {
      return String((JSON.parse(row) as { name?: unknown }).name ?? "");
    } catch {
      return "";
    }
  };
  for (const id of ids.slice(0, FM_BATCH_MAX)) {
    const t = await db.prepare("SELECT blob_hash, row, owner_sub FROM file_trash WHERE item_id = ?").bind(id).first<{ blob_hash: string | null; row: string; owner_sub: string }>();
    if (!t || (owner && t.owner_sub !== owner)) continue;
    const versions = (await db.prepare("SELECT blob_hash FROM file_versions WHERE item_id = ?").bind(id).all<{ blob_hash: string }>()).results;
    const audio = await db.prepare("SELECT r2_key FROM locker_transcript_audio WHERE item_id = ?").bind(id).all<{ r2_key: string }>().catch(() => ({ results: [] as { r2_key: string }[] }));
    await db.batch([
      db.prepare("DELETE FROM file_trash WHERE item_id = ?").bind(id),
      db.prepare("DELETE FROM file_versions WHERE item_id = ?").bind(id),
      db.prepare("DELETE FROM file_uses WHERE item_id = ?").bind(id),
      db.prepare("DELETE FROM locker_comments WHERE item_id = ?").bind(id),
      db.prepare("DELETE FROM locker_item_likes WHERE item_id = ?").bind(id),
    ]);
    await db.batch([db.prepare("DELETE FROM locker_transcripts WHERE item_id = ?").bind(id), db.prepare("DELETE FROM locker_transcript_parts WHERE item_id = ?").bind(id), db.prepare("DELETE FROM locker_transcript_audio WHERE item_id = ?").bind(id)]).catch(() => undefined);
    // 逐字稿用的暫存聲音小段（永久保存的 YouTube 聲音檔 yt-audio/ 不刪）。
    if (env.MEDIA) for (const a of audio.results) if (!a.r2_key.startsWith("yt-audio/") && !a.r2_key.startsWith("blob/")) await env.MEDIA.delete(a.r2_key).catch(() => undefined);
    for (const h of new Set([t.blob_hash, ...versions.map((v) => v.blob_hash)])) await releaseBlob(env, db, h);
    // 還沒搬進底層檔案庫的雲頻道舊檔（locker/ 開頭）：沒有別的地方在用才刪。
    if (env.MEDIA && !t.blob_hash) await dropRawKeys(env, db, t.row);
    // 每天的統計跟著刪；操作紀錄留著（誰在什麼時候永久刪了什麼，查得到）。
    await db.prepare("DELETE FROM file_stat_days WHERE item_id = ?").bind(id).run().catch(() => undefined);
    await db.prepare("DELETE FROM file_text WHERE item_id = ?").bind(id).run().catch(() => undefined);
    await db.batch(forgetDocText(db, [id])).catch(() => undefined);
    if (t.owner_sub === FM_OWNER) logs.push({ itemId: id, name: nameOf(t.row), action: "purge", detail: by ? "" : "回收桶滿 30 天自動清除" });
    n++;
  }
  await logFiles(db, by ?? { sub: "", name: "系統" }, logs);
  return n;
}
/** 排程：回收桶裡過期（超過 30 天）的自動清掉，一輪最多 20 個。 */
export async function purgeExpiredTrash(env: Env, db: D1Database): Promise<number> {
  const { results } = await db.prepare("SELECT item_id FROM file_trash WHERE purge_at < ? ORDER BY purge_at LIMIT 20").bind(nowIso()).all<{ item_id: string }>();
  return results.length ? purgeTrash(env, db, results.map((r) => r.item_id)) : 0;
}
export async function listTrash(ctx: Ctx, owner: string = FM_OWNER): Promise<FileTrashRow[]> {
  const { results } = await ctx.db.prepare("SELECT t.item_id, t.name, t.bytes, t.by_name, t.deleted_at, t.purge_at, t.brands, t.row, b.thumb_key FROM file_trash t LEFT JOIN file_blobs b ON b.hash = t.blob_hash WHERE t.owner_sub = ? ORDER BY t.deleted_at DESC LIMIT 300").bind(owner).all<{ item_id: string; name: string; bytes: number; by_name: string; deleted_at: string; purge_at: string; brands: string; row: string; thumb_key: string | null }>();
  return Promise.all(
    results.map(async (r) => {
      const row = parseRow(r.row);
      const thumb = r.thumb_key ?? (typeof row.thumb_key === "string" ? row.thumb_key : null);
      return { id: r.item_id, name: r.name, bytes: r.bytes, byName: r.by_name, deletedAt: r.deleted_at, purgeAt: r.purge_at, thumbUrl: await rawUrl(ctx.env, thumb), brands: r.brands ? r.brands.split(",") : [], kind: typeof row.kind === "string" ? row.kind : undefined };
    }),
  );
}
const parseRow = (raw: string): Record<string, unknown> => {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
};
/** 永久刪除時：舊位置的主檔與縮圖（不是 blob/ 也不是永久保存的 YouTube 聲音檔），沒有別的項目或回收桶在用才刪。 */
async function dropRawKeys(env: Env, db: D1Database, raw: string): Promise<void> {
  const row = parseRow(raw);
  for (const k of new Set([row.r2_key, row.thumb_key])) {
    if (typeof k !== "string" || !k || k.startsWith("blob/") || k.startsWith("yt-audio/")) continue;
    const used = await db.prepare("SELECT (SELECT COUNT(*) FROM locker_items WHERE r2_key = ?1 OR thumb_key = ?1) + (SELECT COUNT(*) FROM file_trash WHERE instr(row, ?2) > 0) AS n").bind(k, JSON.stringify(k)).first<{ n: number }>();
    if (!used?.n) await env.MEDIA!.delete(k).catch(() => undefined);
  }
}

// ---------- 檔案頁多帶的資料 ----------

/** 哪裡在用：課程附件／教材，帶課程與教材名稱和連結。 */
/**
 * 課程引用檔案總管（杜杜龍 2026-12-19 第二批「課程新增教材／附件從檔案總管挑」）：
 * 做法＝**用連結引用**——教材或附件存的是檔案的永久網址（本站 /f/編號），不複製檔案；點了開檔案頁（預覽、下載、留言都在那裡），
 * 誰看得到照檔案總管自己的設定。這裡只負責記「哪裡在用」（file_uses：xlink＝教材附件、mlink＝教材本身的連結）。
 */
export const libraryIdOfUrl = (u: URL | string | null | undefined, origin: string): string | null => {
  try {
    const url = typeof u === "string" ? new URL(u) : u;
    if (!url || url.origin !== origin) return null;
    return /^\/f\/([A-Za-z0-9_-]{4,40})$/.exec(url.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
};
/** 這個網址是不是檔案總管的檔案；是的話回它的名稱（當教材／附件的預設名稱）。 */
export async function libraryItemOfUrl(db: D1Database, u: URL, origin: string): Promise<{ id: string; name: string } | null> {
  const id = libraryIdOfUrl(u, origin);
  if (!id) return null;
  return (await db.prepare("SELECT id, name FROM locker_items WHERE id = ? AND owner_sub = ?").bind(id, FM_OWNER).first<{ id: string; name: string }>().catch(() => null)) ?? null;
}
/** 記下（或更新）一筆引用；網址不是檔案總管的檔案就只清掉舊的那筆。kind：xlink＝附件（ref＝附件編號）、mlink＝教材連結（ref＝教材編號）。 */
export async function syncLinkUse(db: D1Database, kind: "xlink" | "mlink", refId: string, u: URL | null, origin: string, courseId: string, lessonId: string): Promise<void> {
  try {
    const it = u ? await libraryItemOfUrl(db, u, origin) : null;
    await db.prepare("DELETE FROM file_uses WHERE kind = ? AND ref_id = ?").bind(kind, refId).run();
    if (it) await db.prepare("INSERT OR IGNORE INTO file_uses (item_id, kind, ref_id, course_id, lesson_id) VALUES (?, ?, ?, ?, ?)").bind(it.id, kind, refId, courseId, lessonId).run();
  } catch {
    /* 資料表還沒建好（migration 未套用）：不影響新增教材 */
  }
}
/** 連結式的引用：教材或附件被刪掉、網址被換掉後就不算了（刪除的地方很多，所以讀的時候順手核對、清掉失效的）。 */
async function pruneLinkUses(db: D1Database, itemId: string): Promise<void> {
  const like = `%/f/${itemId}`;
  await db.batch([
    db.prepare("DELETE FROM file_uses WHERE item_id = ? AND kind = 'xlink' AND NOT EXISTS (SELECT 1 FROM lesson_extras e WHERE e.id = file_uses.ref_id AND e.link_url LIKE ?)").bind(itemId, like),
    db.prepare("DELETE FROM file_uses WHERE item_id = ? AND kind = 'mlink' AND NOT EXISTS (SELECT 1 FROM lesson_attachments a WHERE a.lesson_id = file_uses.ref_id AND a.kind = 'link' AND a.link_url LIKE ?)").bind(itemId, like),
  ]).catch(() => undefined);
}
export async function fileUses(db: D1Database, itemId: string): Promise<FileUse[]> {
  await pruneLinkUses(db, itemId);
  const { results } = await db
    .prepare(
      `SELECT u.kind, u.ref_id, u.course_id, u.lesson_id, COALESCE(c.title, '') AS course, COALESCE(l.title, '') AS lesson, COALESCE(c.host_center_key, '') AS center
       FROM file_uses u LEFT JOIN courses c ON c.id = u.course_id LEFT JOIN lessons l ON l.id = u.lesson_id WHERE u.item_id = ? ORDER BY u.created_at LIMIT 100`,
    )
    .bind(itemId)
    .all<{ kind: string; ref_id: string; course_id: string; lesson_id: string; course: string; lesson: string; center: string }>();
  return results.map((r) => ({
    kind: r.kind,
    refId: r.ref_id,
    courseId: r.course_id,
    lessonId: r.lesson_id,
    title: (r.course || "（課程已刪除）").replace(/\n/g, ""),
    where: [r.lesson.replace(/\n/g, ""), r.kind === "lesson" || r.kind === "mlink" ? "教材" : "附件"].filter(Boolean).join(" · "),
    href: r.course ? `/course/${r.course_id}${r.lesson_id ? `?lesson=${r.lesson_id}` : ""}` : null,
  }));
}
export async function fileDetail(ctx: Ctx, it: ItemRow, manage: boolean): Promise<FileDetail> {
  const db = ctx.db;
  const me = ctx.session?.sub ?? "";
  const extra = manage ? await Promise.all([fileStats(db, it.id), fileLogs(db, { itemId: it.id, limit: 15 })]).catch(() => null) : null;
  const [meta, brandIds, brands, uses, versions] = await Promise.all([
    metaRow(db, it.id),
    db.prepare("SELECT brand_id FROM file_brands WHERE item_id = ? AND brand_id != ''").bind(it.id).all<{ brand_id: string }>(),
    allBrands(db),
    fileUses(db, it.id),
    manage ? db.prepare("SELECT v.id, v.ver, v.name, v.bytes, v.by_name, v.uploaded_at, v.replaced_at, b.r2_key FROM file_versions v LEFT JOIN file_blobs b ON b.hash = v.blob_hash WHERE v.item_id = ? ORDER BY v.ver DESC LIMIT 10").bind(it.id).all<{ id: string; ver: number; name: string; bytes: number; by_name: string; uploaded_at: string; replaced_at: string; r2_key: string | null }>() : null,
  ]);
  const ids = brandIds.results.map((r) => r.brand_id);
  // 上台者（杜杜龍 2026-12-21）：用到這個檔案的教材，主要上台者＋其他上台者，同名只列一次。
  const lessonIds = [...new Set(uses.map((u) => u.lessonId).filter((x): x is string => !!x))].slice(0, 50);
  const sharerList: { name: string; title: string }[] = [];
  if (lessonIds.length) {
    const { results: ls } = await db.prepare(`SELECT sharer, sharer_title, extra_sharers FROM lessons WHERE id IN (${inMarks(lessonIds.length)})`).bind(...lessonIds).all<{ sharer: string; sharer_title: string; extra_sharers: string | null }>();
    for (const l of ls) for (const x of [{ name: l.sharer, title: l.sharer_title }, ...parseExtraSharers(l.extra_sharers)]) if (x.name?.trim() && !sharerList.some((y) => y.name === x.name.trim())) sharerList.push({ name: x.name.trim(), title: x.title ?? "" });
  }
  const faces = sharerList.length ? await sharerFaces(db, sharerList.map((x) => x.name)).catch(() => new Map<string, { url: string }>()) : new Map<string, { url: string }>();
  const subRows = ids.length ? (await db.prepare(`SELECT brand_id, COUNT(*) AS n, SUM(member_sub = ?) AS mine FROM brand_subs WHERE brand_id IN (${inMarks(ids.length)}) GROUP BY brand_id`).bind(me, ...ids).all<{ brand_id: string; n: number; mine: number }>()).results : [];
  const subOf = new Map(subRows.map((r) => [r.brand_id, r]));
  const vers: FileVersion[] = await Promise.all((versions?.results ?? []).map(async (v) => ({ id: v.id, ver: v.ver, name: v.name, bytes: v.bytes, byName: v.by_name, uploadedAt: v.uploaded_at, replacedAt: v.replaced_at, url: await rawUrl(ctx.env, v.r2_key, { name: v.name, download: true }) })));
  // 所在的資料夾（由外到內的名稱；最多往上找 8 層）。
  const folderId = (meta as { folder_id?: string } | null)?.folder_id ?? "";
  const names: string[] = [];
  for (let id = folderId, i = 0; id && i < 8; i++) {
    const f = await db.prepare("SELECT name, parent_id FROM file_folders WHERE id = ?").bind(id).first<{ name: string; parent_id: string }>().catch(() => null);
    if (!f) break;
    names.unshift(f.name);
    id = f.parent_id;
  }
  return {
    sharers: sharerList.map((x) => ({ ...x, face: faces.get(nameKey(x.name))?.url ?? null })),
    ...(names.length ? { folder: { id: folderId, path: names.join(" › ") } } : {}),
    aud: fileAudOf(it.level, cleanLockerRule(it.level_rule)),
    ftype: itemTypeOf({ ...it, ftype: it.kind === "link" ? it.ftype : (meta?.ftype ?? null) }),
    brands: ids.flatMap((id) => {
      const b = brands.find((x) => x.id === id);
      return b ? [{ id, name: b.name, subscribed: !!subOf.get(id)?.mine, subs: subOf.get(id)?.n ?? 0 }] : [];
    }),
    ver: meta?.ver ?? 1,
    pages: meta?.pages ?? 0,
    note: meta?.note ?? "",
    source: meta?.source ?? "",
    uses,
    versions: vers,
    can: { manage },
    iwork: iworkAppOf(it.name),
    ...(manage && it.kind === "link" ? { typeBy: typeByOf(it) } : {}),
    ...(manage && extra ? { stats: extra[0], log: extra[1].rows } : {}),
  };
}

// ---------- 品牌訂閱 ----------

/** 訂閱／取消訂閱品牌（按了就生效）。回傳現在的狀態與訂閱人數。 */
export async function toggleBrandSub(ctx: Ctx, s: Session, brandId: string): Promise<{ subscribed: boolean; subs: number }> {
  if (!(await allBrands(ctx.db)).some((b) => b.id === brandId)) fail(404, "not_found", "找不到這個品牌");
  const had = await ctx.db.prepare("DELETE FROM brand_subs WHERE brand_id = ? AND member_sub = ?").bind(brandId, s.sub).run();
  if (!had.meta?.changes) await ctx.db.prepare("INSERT OR IGNORE INTO brand_subs (brand_id, member_sub) VALUES (?, ?)").bind(brandId, s.sub).run();
  const n = (await ctx.db.prepare("SELECT COUNT(*) AS n FROM brand_subs WHERE brand_id = ?").bind(brandId).first<{ n: number }>())?.n ?? 0;
  return { subscribed: !had.meta?.changes, subs: n };
}
/**
 * 排程（每 10 分鐘）：品牌有新素材時通知訂閱者。
 * - **同一個品牌同一天併成一則**（「紐崔萊 今天新增 12 個素材」），不會一個檔案洗一則。
 * - **只通知訂閱者看得到的檔案**：公開、全部會員的才通知；寰宇白金以上、自訂、只有管理員的不通知（排程不知道每位訂閱者的獎銜，寧可不通知也不洩漏）。
 * - 一個檔案屬於兩個品牌、同時訂閱兩邊的人：兩個品牌各併一則（每個品牌一天最多一則）。
 * - 上傳的人自己不通知。
 */
export async function notifyBrands(db: D1Database): Promise<number> {
  const { results } = await db
    .prepare("SELECT m.item_id AS id, m.aud, i.name, i.created_by FROM file_meta m JOIN locker_items i ON i.id = m.item_id WHERE m.told = 0 ORDER BY i.created_at LIMIT 200")
    .all<{ id: string; aud: FileAud; name: string; created_by: string | null }>();
  if (!results.length) return 0;
  const brands = new Map((await allBrands(db)).map((b) => [b.id, b.name]));
  const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  let sent = 0;
  const subsOf = new Map<string, string[]>();
  for (const it of results) {
    const stmts: D1PreparedStatement[] = [];
    if (it.aud === "public" || it.aud === "members") {
      const bids = (await db.prepare("SELECT brand_id FROM file_brands WHERE item_id = ? AND brand_id != ''").bind(it.id).all<{ brand_id: string }>()).results.map((r) => r.brand_id);
      for (const bid of bids) {
        if (!subsOf.has(bid)) subsOf.set(bid, (await db.prepare("SELECT member_sub FROM brand_subs WHERE brand_id = ?").bind(bid).all<{ member_sub: string }>()).results.map((r) => r.member_sub));
        for (const sub of subsOf.get(bid)!) {
          if (sub === it.created_by) continue;
          stmts.push(...notifyMerged(db, sub, "brand_new", `brand:${bid}:${day}`, 24 * 60, `${brands.get(bid) ?? "你訂閱的品牌"} 有新素材`, it.name, `/files?brand=${encodeURIComponent(bid)}`, true));
          sent++;
        }
      }
    }
    stmts.push(db.prepare("UPDATE file_meta SET told = 1 WHERE item_id = ?").bind(it.id));
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  }
  return sent;
}
export { FILE_AUD_LABEL };

/**
 * 課程檔案的「誰看得到」跟著課程（杜杜龍 2026-12-21「它的瀏覽權限是依照該課程的設定」）：
 * 被課程教材／附件用到的檔案（file_uses），權限一律照用到它的課程算，取最寬的一堂：
 * 已上架、誰能瀏覽＝所有人（含私密連結訪客可）且沒有獎銜限制 → 所有人；其他已上架的 → 會員；都沒上架 → 只有管理員。
 * 排程每 10 分鐘跑一次（掃描課程檔案之後），改過才寫。
 */
export async function syncCourseFileAud(db: D1Database): Promise<number> {
  // 每一筆＝一個檔案在一堂課：lv 2＝所有人、1＝會員（沒獎銜限制）、3＝要某個獎銜以上（杜杜龍 2026-12-21 選「跟課程頁完全一樣」）、0＝沒上架。
  const { results } = await db
    .prepare(
      `SELECT u.item_id AS id, m.aud AS cur, i.level_rule AS curRule, COALESCE(c.min_rank_code, 'none') AS rk,
         CASE WHEN c.status != 'published' THEN 0 WHEN COALESCE(c.min_rank_code, 'none') NOT IN ('none', '') THEN 3 WHEN c.view_scope IN ('all', 'link_guest') THEN 2 ELSE 1 END AS lv
       FROM file_uses u JOIN courses c ON c.id = u.course_id JOIN file_meta m ON m.item_id = u.item_id JOIN locker_items i ON i.id = u.item_id`,
    )
    .all<{ id: string; cur: FileAud; curRule: string | null; rk: string; lv: number }>();
  const best = new Map<string, { cur: FileAud; curRule: string | null; lv: number; rk: string }>();
  const rank = (lv: number) => (lv === 2 ? 4 : lv === 1 ? 3 : lv === 3 ? 2 : 1); // 越大越寬
  for (const r of results) {
    const b = best.get(r.id);
    if (!b || rank(r.lv) > rank(b.lv)) best.set(r.id, { cur: r.cur, curRule: r.curRule, lv: r.lv, rk: r.rk });
  }
  const stmts: D1PreparedStatement[] = [];
  for (const [id, b] of best) {
    const aud: FileAud = b.lv === 2 ? "public" : b.lv === 1 ? "members" : b.lv === 3 ? "custom" : "admin";
    const lv = b.lv === 3 ? { level: "custom", rule: { minRank: b.rk } as LockerRule } : fileLevelOf(aud);
    const rule = lv.rule ? JSON.stringify(lv.rule) : null;
    if (aud === b.cur && (rule ?? null) === (b.curRule ?? null)) continue;
    stmts.push(db.prepare("UPDATE file_meta SET aud = ? WHERE item_id = ?").bind(aud, id));
    stmts.push(db.prepare("UPDATE locker_items SET level = ?, level_rule = ? WHERE id = ?").bind(lv.level, rule, id));
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length / 2;
}

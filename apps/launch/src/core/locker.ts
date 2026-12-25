import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
/**
 * Line儲存櫃的共用核心（杜杜龍 2026-12-11，規則見 docs/rules/line-locker.md）：
 * 誰可以看／編輯、存檔（照片收到就壓縮、影片與檔案邊讀邊存）、有期限的讀取網址、列出資料夾與檔案、掛進「檔案與相簿」。
 * LINE 收訊與綁定在 ../line.ts；網址在 ../routes/locker.ts。
 */
import { FOUNDER_ROLE, isFounder } from "./founder.ts";
import { FM_NAME, FM_OWNER, itemTypeOf } from "../contract/files.ts";
import { linkStartStmts } from "./item-type.ts";
import { BLOB_KEY_RE, type BlobRow, adoptBlob, blobRow, blobTempDir, dropSpare, putBlobData, releaseBlob, reviveBlob, setBlobThumb } from "./file-blobs.ts";
import { isFileManager } from "./files-access.ts";
import { exifTakenDate } from "./exif-date.ts";
import { cleanLockerRule, ruleAllows, type LockerViewer } from "../contract/locker.ts";
import { isSphUrl, lockerYoutubeId, DEMO_MEMBERS, LOCKER_FOLDER_DEPTH_MAX, LOCKER_ITEM_NAME_MAX, LOCKER_KINDS, LOCKER_NAME, FOUNDER_LOCKER_LEVEL, LOCKER_LEVELS, LOCKER_LEVEL_DEFAULT, LOCKER_TIER, LOCKER_VIEW_ALL_RANK, levelRank, lockerKindOf, toLevel, type AlbumFolder, type LockerFolder, type LockerDefault, type LockerDefaultKind, type LockerInfo, type LockerItem, type LockerKind, type LockerLevel, type LockerVisibility } from "../contract.ts";
import { lookupAfterMeeting, lookupCenterLabels, lookupDisplayName, lookupLegalNames, lookupSharerRank } from "../central-lookups.ts";
import { gjEmbedUrl, gjIdOf, gjThumbUrl, gjWatchUrl } from "../contract/ganjing.ts";
import { gjOfUrl } from "./ganjing.ts";
import type { D1Database, Env } from "../d1.ts";
import { fetchLinkTitle, isPublicHost } from "../link-title.ts";
import { ImportError, streamToR2 } from "../material-files.ts";
import { cleanSlug, customAlbumPath } from "./album-paths.ts";
import { loadConfig } from "../ui-config.ts";
import { quotaFor } from "./locker-quota.ts";
import { teamRelated } from "../central-team.ts";
import { realImageType, transformableInput } from "../thumb-store.ts";
import { centerKey, rankEligibilityChecked } from "../central.ts";
import { type Ctx, type Session, busy, demoEnabled, eligibilityFor, fail, randomToken, ranks } from "./base.ts";
import { pausedNow } from "./guard.ts";

export type LockerRow = { owner_sub: string; owner_name: string; slug: string; center_key: string | null; center_label: string; visibility: LockerVisibility; min_rank: string; link_token: string; invite_token: string; created_at: string; /** 會員確認過自己的會員編號了沒（1＝確認過）。 */ code_ok?: number; /** 新檔案預設誰看得到（JSON，見 readLockerDefault）。 */ def_line?: string | null; def_upload?: string | null };
export type ItemRow = { id: string; owner_sub: string; folder_id: string; kind: LockerKind; name: string; r2_key: string | null; thumb_key: string | null; url: string | null; mime: string; bytes: number; bytes_before: number; width: number; height: number; duration_sec: number; compress: string; source: string; embed_url?: string | null; ext_thumb?: string | null; /** 視頻號連結下載成影片的狀態（core/locker-grab.ts）。 */ grab?: string; grab_note?: string; created_by: string | null; created_name: string; created_at: string; ocr_text?: string; event_date?: string | null; taken_at?: string | null; public?: number; level?: string; level_rule?: string | null; share_no?: string | null; share_code?: string | null; /** 檔案本體在底層檔案庫（內容指紋）；有值＝不可以直接刪雲端檔案。 */ blob_hash?: string | null; /** 分類（兩邊共用，core/item-type.ts）。 */ ftype?: string | null; link_chk?: number; ftype_lock?: number; /** 沒有底層檔案庫的檔案自己的背景封面狀態（1＝做好了）。 */ cover_srv?: number };
/** 檔案總管的項目也存在 locker_items（owner_sub＝FM_OWNER，杜杜龍 2026-12-19）：blob_hash 有值＝檔案本體放在底層檔案庫、可能和別的項目共用，刪除時不可以直接刪雲端檔案（見 deleteItems）。 */
export type FolderRow = { id: string; owner_sub: string; parent_id: string; name: string; slug: string; public?: number; level?: string; level_rule?: string | null };
/**
 * 這個人看得到這個權限的東西嗎（杜杜龍 2026-12-16 五種權限）：順位在 tier 以內就看得到；
 * direct＝直接用連結打開這一個檔案（「有連結的人」不論身分都看得到）。
 */
export const canSeeLevel = (tier: number, level: string | null | undefined, direct = false): boolean => levelRank(level) <= tier || (direct && toLevel(level) === "link");
/** 看的人：順位＋身分（自訂條件用）。只給數字＝只有順位（訪客或舊呼叫）。 */
export type Seer = number | { tier: number; viewer?: LockerViewer | null };
const seerTier = (a: Seer): number => (typeof a === "number" ? a : a.tier);
/**
 * 這個人看得到這一個檔案／資料夾嗎（杜杜龍 2026-12-17 加「自訂」）：先照順位（canSeeLevel），
 * 「自訂」另外看條件（所有會員／獎銜以上／中心／指定會員，符合任何一項；主人照順位本來就看得到）。全站判斷一律用這個。
 */
export const canSeeRow = (a: Seer, row: { level?: string | null; level_rule?: string | null }, direct = false): boolean =>
  canSeeLevel(seerTier(a), row.level, direct) || (row.level === "custom" && typeof a !== "number" && ruleAllows(cleanLockerRule(row.level_rule), a.viewer));
/** 看的人在儲存櫃裡「走得進去」的資料夾：自己看得到，而且上面每一層也都看得到。 */
export function reachableFolderIds(folders: FolderRow[], tier: Seer): Set<string> {
  const by = new Map(folders.map((f) => [f.id, f]));
  const out = new Set<string>();
  for (const f of folders) {
    let ok = true;
    for (let x: FolderRow | undefined = f, i = 0; x && i < 30; x = by.get(x.parent_id), i++) if (!canSeeRow(tier, x)) (ok = false), (i = 99);
    if (ok) out.add(f.id);
  }
  return out;
}
/** 改資料夾的「誰看得到」：這個資料夾與底下各層的資料夾、檔案一起改（杜杜龍 2026-12-16：同一批一起設定）。 */
export async function setFolderLevel(db: D1Database, owner: string, folderId: string, level: LockerLevel, rule: string | null = null): Promise<void> {
  const folders = await foldersOf(db, owner);
  const ids = new Set([folderId]);
  for (let grew = true, i = 0; grew && i < 30; i++) {
    grew = false;
    for (const f of folders) if (!ids.has(f.id) && ids.has(f.parent_id)) (ids.add(f.id), (grew = true));
  }
  const list = [...ids];
  const stmts = [];
  for (let i = 0; i < list.length; i += 50) {
    const ch = list.slice(i, i + 50);
    const q = ch.map(() => "?").join(",");
    stmts.push(db.prepare(`UPDATE locker_folders SET level = ?, level_rule = ? WHERE owner_sub = ? AND id IN (${q})`).bind(level, rule, owner, ...ch));
    stmts.push(db.prepare(`UPDATE locker_items SET level = ?, level_rule = ?, level_pending = 0 WHERE owner_sub = ? AND folder_id IN (${q})`).bind(level, rule, owner, ...ch));
  }
  await db.batch(stmts);
}
/** SQL：順位在 tier 以內的權限（給 IN (...) 用）。 */
export const levelsUpTo = (tier: number): string => LOCKER_LEVELS.filter((l) => levelRank(l) <= tier).map((l) => `'${l}'`).join(", ") || "''";
export const ITEM_COLS = "id, owner_sub, folder_id, kind, name, r2_key, thumb_key, url, mime, bytes, bytes_before, width, height, duration_sec, compress, source, embed_url, ext_thumb, created_by, created_name, created_at, ocr_text, event_date, taken_at, public, level, level_rule, share_no, share_code, blob_hash, ftype, link_chk, ftype_lock, cover_srv, grab, grab_note";
const ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
export const lockerId = (n = 10): string => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ID_CHARS[b % ID_CHARS.length]).join("");
const MB = 1024 * 1024;
/** 照片整張放進記憶體壓縮的上限；更大的當成一般檔案原樣存。 */
const IMAGE_MEM_MAX = 40 * MB;

// ---------- 會員的基本資料（真實姓名、中心、獎銜） ----------

export type MemberFacts = { name: string; centerKey: string | null; centerLabel: string; rankCode: string | null; /** 會員中心這次有一項沒有回答：空的欄位是「還不知道」，不可以寫回資料庫、也不可以拿來說他不符合。 */ unsure?: boolean };
/** 用會員編號向會員中心查：真實姓名（只用本名，杜杜龍 2026-12-12；沒填顯示「（未填本名）」）、中心、獎銜代碼。示範會員直接用內建資料。只在記憶體用，獎銜不存資料庫。 */
export async function memberFacts(env: Env, sub: string, nickname = ""): Promise<MemberFacts> {
  const demo = DEMO_MEMBERS.find((m) => m.sub === sub);
  if (demo) return { name: demo.name, centerKey: demo.center ? centerKey(demo.center) : null, centerLabel: demo.center ?? "", rankCode: demo.rankCode };
  const secret = env.CENTRAL_SERVICE_SECRET;
  let unsure = false;
  const noAnswer = () => void (unsure = true);
  const [legal, centers, rank] = await Promise.all([lookupLegalNames(secret, [sub], noAnswer).catch(() => new Map<string, string>()), lookupCenterLabels(secret, [sub], noAnswer).catch(() => new Map<string, string>()), lookupSharerRank(secret, sub, noAnswer).catch(() => null)]);
  const label = centers.get(sub) ?? "";
  return { name: (legal.get(sub) || (nickname && nickname !== NO_LEGAL_NAME ? nickname : "") || NO_LEGAL_NAME).trim().slice(0, 50), centerKey: label ? centerKey(label) : null, centerLabel: label, rankCode: rank?.rankCode ?? null, ...(unsure ? { unsure: true } : {}) };
}

/** 實際的門檻獎銜：最低獎銜和「最低一級容量」取比較高的那個（沒有對應任何一級容量＝不開放，杜杜龍 2026-12-16）。 */
export function lockerGateRank(app: { lockerMinRank: string; lockerTiers: { rank: string }[] }, rankMap: Map<string, { order: number }>): string {
  const ord = (c: string) => rankMap.get(c)?.order ?? -1;
  const lowest = app.lockerTiers.filter((t) => ord(t.rank) >= 0).sort((a, b) => ord(a.rank) - ord(b.rank))[0]?.rank;
  return lowest && ord(lowest) > ord(app.lockerMinRank) ? lowest : app.lockerMinRank;
}

/** 這位會員的獎銜能不能擁有儲存櫃（後台設定的門檻，預設白金）。有登入身分就用登入身分問；沒有（LINE 收訊時）用會員編號查獎銜。 */
export async function canOwnLocker(env: Env, db: D1Database, sub: string, session?: Session | null): Promise<boolean> {
  const rankMap = await ranks(db);
  const min = lockerGateRank((await loadConfig(db)).app, rankMap);
  if (session && session.sub === sub) {
    if (session.roles.includes("super_admin")) return true;
    return (await eligibilityFor(session, rankMap, [min])).get(min) === true;
  }
  return rankReaches((await memberFacts(env, sub)).rankCode, min, rankMap);
}
const rankReaches = (code: string | null, min: string, rankMap: Map<string, { order: number }>): boolean => {
  const mine = code ? rankMap.get(code)?.order : undefined;
  const need = rankMap.get(min)?.order;
  return mine !== undefined && need !== undefined && mine >= need;
};
/** LINE 收訊用（沒有登入身分）：yes＝可以收、no＝會員中心明確說獎銜不夠、unknown＝會員中心這次沒有回答（先留著、排程再存，不可以回「不符合資格」把東西丟掉）。 */
export async function lineOwnerState(env: Env, db: D1Database, sub: string): Promise<{ state: "yes" | "no" | "unknown"; facts: MemberFacts }> {
  const [rankMap, cfg, facts] = await Promise.all([ranks(db), loadConfig(db), memberFacts(env, sub)]);
  const ok = rankReaches(facts.rankCode, lockerGateRank(cfg.app, rankMap), rankMap);
  return { state: ok ? "yes" : facts.unsure && !facts.rankCode ? "unknown" : "no", facts };
}

/**
 * 「我 › 儲存櫃」用的資格判斷，三種答案（杜杜龍 2026-12-18）：yes＝可以、no＝會員中心明確說不符合、unknown＝會員中心這次沒回應。
 * 以前問不到一律當成「不符合」，符合資格的人會看到資格表、看不到「加好友」；現在問不到就回 unknown，畫面稍後自動再問。
 * 快取裡的「不符合」超過 15 秒就重新問一次（剛補好獎銜的人不用等 10 分鐘；畫面每幾秒自動再問，也不會每次都打擾會員中心）。LINE 收訊那邊照舊用 canOwnLocker（問不到就不收）。
 */
export async function lockerEligibility(env: Env, db: D1Database, sub: string, session: Session): Promise<"yes" | "no" | "unknown"> {
  if (session.sub !== sub || session.kind !== "central") return (await canOwnLocker(env, db, sub, session)) ? "yes" : "no";
  if (session.roles.includes("super_admin")) return "yes";
  const rankMap = await ranks(db);
  const min = lockerGateRank((await loadConfig(db)).app, rankMap);
  const got = await rankEligibilityChecked(sub, session.token, min, 15_000);
  return got === null ? "unknown" : got ? "yes" : "no";
}

// ---------- 儲存櫃 ----------

export const lockerRow = (db: D1Database, owner: string) => db.prepare("SELECT * FROM lockers WHERE owner_sub = ?").bind(owner).first<LockerRow>();
/** 檔案總管（杜杜龍 2026-12-19）不是會員的儲存櫃，lockers 表沒有它；以「單一檔案」為中心的地方（檔案頁、留言、讚）用這一份假的列來算權限。 */
export const fmRow = (): LockerRow => ({ owner_sub: FM_OWNER, owner_name: FM_NAME, slug: "", center_key: null, center_label: "", visibility: "public", min_rank: "", link_token: "", invite_token: "", created_at: "" });
/**
 * 讀檔案所在的儲存櫃：一般會員＝lockers 那一列；檔案總管的檔案＝fmRow。
 * **只給「以單一檔案為中心」的地方用**（檔案頁、留言板、逐字稿）；帶 owner 參數的網址（上傳、資料夾、整櫃清單）一律用 lockerRow，
 * 所以檔案總管不會被當成某個人的儲存櫃來操作（那些網址對它一律回「找不到這個儲存櫃」）。
 */
export const lockerRowOf = (db: D1Database, owner: string): Promise<LockerRow | null> => (owner === FM_OWNER ? Promise.resolve(fmRow()) : lockerRow(db, owner));

/** 沒有就建立（資料夾名稱＝真實姓名）；有的話，姓名或中心變了就跟著更新。 */
export async function ensureLocker(db: D1Database, owner: string, facts: MemberFacts): Promise<LockerRow> {
  const cur = await lockerRow(db, owner);
  if (cur && facts.unsure) return cur; // 會員中心這次沒有回答：不可以把名字、中心改成空的
  if (cur) {
    if (cur.owner_name !== facts.name || (cur.center_key ?? "") !== (facts.centerKey ?? "") || cur.center_label !== facts.centerLabel) {
      await db.prepare("UPDATE lockers SET owner_name = ?, center_key = ?, center_label = ? WHERE owner_sub = ?").bind(facts.name, facts.centerKey, facts.centerLabel, owner).run();
      return { ...cur, owner_name: facts.name, center_key: facts.centerKey, center_label: facts.centerLabel };
    }
    return cur;
  }
  // 網址名稱：預設＝姓名；同名的第二位加上 -2、-3…（之後可以自訂）。
  const base = cleanSlug(facts.name) || "member";
  let slug = base;
  for (let i = 2; i < 200; i++) {
    const hit = await db.prepare("SELECT 1 AS x FROM lockers WHERE slug = ? COLLATE NOCASE").bind(slug).first();
    if (!hit) break;
    slug = `${base}-${i}`;
  }
  await db.prepare("INSERT OR IGNORE INTO lockers (owner_sub, owner_name, slug, center_key, center_label, link_token, invite_token) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(owner, facts.name, slug, facts.centerKey, facts.centerLabel, randomToken(12), randomToken(12)).run();
  await lockerRootAlbum(db, true); // 第一個儲存櫃建立時，確保「檔案與相簿」裡有「Line儲存櫃」這個相簿
  return (await lockerRow(db, owner))!;
}

// ---------- 誰可以看、誰可以改 ----------

export type Access = { view: boolean; edit: boolean; manage: boolean; /** 看不到的原因（給鎖頭顯示）。 */ reason: string; /** 看的人的身分（自訂權限用；沒登入＝null）。 */ viewer?: LockerViewer | null; /** 看得到哪一順位以內（LOCKER_TIER；主人＝4）。 */ tier: number };

/**
 * 一次算好這個人對很多個儲存櫃的權限（杜杜龍 2026-12-16 五種權限，取代舊的固定規則與共同協作者）：
 * 主人＝全部（含私密）；寰宇白金以上（中央判斷是寰宇夥伴＋獎銜達白金）、創辦人、超級管理員＝看到「寰宇白金以上」以內；
 * 團隊上線＋下線＝看到「我的團隊」以內；其他會員與訪客＝只看到「公開」（「有連結的人」用連結直接打開才看得到）。
 * 私密只有主人自己，超級管理員與創辦人也看不到。可以改的只有主人與超級管理員（超級管理員只能動他看得到的）。
 */
export async function accessMany(ctx: Ctx, rows: LockerRow[], _linkToken = ""): Promise<Map<string, Access>> {
  const out = new Map<string, Access>();
  if (!rows.length) return out;
  const s = ctx.session;
  const superAdmin = !!s?.roles.includes("super_admin");
  const rankMap = await ranks(ctx.db);
  const elig = s ? await eligibilityFor(s, rankMap, [...new Set([LOCKER_VIEW_ALL_RANK, ...rankMap.keys()])]).catch(() => new Map<string, boolean>()) : new Map<string, boolean>();
  const platinum = superAdmin || !!s?.roles.includes(FOUNDER_ROLE) || (!!s?.hglobal && elig.get(LOCKER_VIEW_ALL_RANK) === true);
  // 團隊上線＋下線（串接指令 2026-12-12.2）：白金以上本來就看得比團隊多，不用問；其他人才問中央。
  const askTeam = s && s.kind === "central" && !platinum ? rows.map((r) => r.owner_sub).filter((o) => o !== s.sub && o !== FM_OWNER) : [];
  const team = askTeam.length && s && s.kind === "central" ? await teamRelated({ sub: s.sub, token: s.token }, askTeam, () => void (s.unsure = s.partial = true)).catch(() => new Set<string>()) : new Set<string>();
  // 自訂權限用的身分（杜杜龍 2026-12-17）：所屬中心、符合哪些獎銜門檻。
  const viewer: LockerViewer | null = s ? { sub: s.sub, centers: s.center ? [...new Set([centerKey(s.center.label), centerKey(s.center.key)])] : [], ranks: [...elig].filter(([, ok]) => ok).map(([c]) => c) } : null;
  const rel = viewer ? await ownerRelations(ctx, viewer, rows.map((r) => r.owner_sub).filter((o) => o !== FM_OWNER && o !== viewer.sub)) : new Map<string, LockerViewer>();
  for (const r of rows) {
    // 檔案總管（杜杜龍 2026-12-19）：沒有「主人」；管理員（超級管理員或被開放「檔案總管管理」的人）＝全部看得到、可以改，
    // 寰宇白金以上看到「寰宇白金以上」以內，其他人只看到「公開」；「全部會員」「自訂」另外照條件（canSeeRow）。
    if (r.owner_sub === FM_OWNER) {
      const mgr = await isFileManager(ctx);
      out.set(r.owner_sub, { view: true, edit: mgr, manage: mgr, reason: "", tier: mgr ? LOCKER_TIER.owner : platinum ? LOCKER_TIER.platinum : LOCKER_TIER.everyone, viewer });
      continue;
    }
    if (s && s.sub === r.owner_sub) {
      out.set(r.owner_sub, { view: true, edit: true, manage: true, reason: "", tier: LOCKER_TIER.owner, viewer });
      continue;
    }
    const tier = platinum ? LOCKER_TIER.platinum : team.has(r.owner_sub) ? LOCKER_TIER.team : LOCKER_TIER.everyone;
    out.set(r.owner_sub, { view: true, edit: superAdmin, manage: superAdmin, reason: s ? "" : "登入後可以看到更多", tier, viewer: rel.get(r.owner_sub) ?? viewer });
  }
  return out;
}
/**
 * 「自訂」的「相同中心／相同會後會小組」（杜杜龍 2026-12-21）：看的人和每個主人是不是同中心、同小組。
 * 只有主人真的有用到這兩項的檔案或資料夾時才問中央（中央查詢有 10 分鐘記憶），一般瀏覽不多花時間。
 */
async function ownerRelations(ctx: Ctx, viewer: LockerViewer, owners: string[]): Promise<Map<string, LockerViewer>> {
  const out = new Map<string, LockerViewer>();
  const ids = [...new Set(owners)].slice(0, 100);
  if (!ids.length) return out;
  const marks = ids.map(() => "?").join(",");
  const like = `level = 'custom' AND (level_rule LIKE '%"sameCenter":true%' OR level_rule LIKE '%"sameAmg":true%')`;
  const { results } = await ctx.db
    .prepare(`SELECT DISTINCT owner_sub FROM locker_items WHERE owner_sub IN (${marks}) AND ${like} UNION SELECT DISTINCT owner_sub FROM locker_folders WHERE owner_sub IN (${marks}) AND ${like}`)
    .bind(...ids, ...ids)
    .all<{ owner_sub: string }>()
    .catch(() => ({ results: [] as { owner_sub: string }[] }));
  const need = results.map((r) => r.owner_sub);
  if (!need.length) return out;
  const secret = ctx.env.CENTRAL_SERVICE_SECRET;
  const norm = (v: string | null | undefined) => (v ?? "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const [centers, amg] = await Promise.all([lookupCenterLabels(secret, need).catch(() => new Map<string, string>()), lookupAfterMeeting(secret, [viewer.sub, ...need]).catch(() => new Map<string, string | null>())]);
  const mine = norm(amg.get(viewer.sub));
  for (const o of need) {
    const oc = centers.get(o);
    const og = norm(amg.get(o));
    out.set(o, { ...viewer, sameCenter: !!oc && viewer.centers.includes(centerKey(oc)), sameAmg: !!mine && mine === og });
  }
  return out;
}
/** 看不到某個權限的檔案時給的原因。 */
export function levelDeniedText(level: string | null | undefined, loggedIn: boolean): string {
  const l = toLevel(level);
  if (l === "private") return "這是主人的私密檔案，只有他自己看得到";
  if (l === "custom") return loggedIn ? "這個檔案只開放給主人指定的對象" : "這個檔案只開放給主人指定的對象，請先登入";
  if (l === "platinum") return "這個檔案只開放給寰宇白金以上的夥伴";
  if (l === "team") return loggedIn ? "這個檔案只開放給他的團隊上線與下線" : "這個檔案只開放給他的團隊，請先登入";
  return loggedIn ? "沒有權限看這個檔案" : "請先登入";
}
/** 看不到檔案總管某個檔案時給的原因。 */
export function fmDeniedText(level: string | null | undefined, loggedIn: boolean): string {
  const l = toLevel(level);
  if (l === "private") return "這個檔案只有檔案下載的管理員看得到";
  if (l === "platinum" || l === "team") return "這個檔案只開放給寰宇白金以上的夥伴";
  return loggedIn ? "這個檔案只開放給指定的對象" : "這個檔案要登入後才看得到";
}
export async function lockerAccess(ctx: Ctx, row: LockerRow, linkToken = ""): Promise<Access> {
  return (await accessMany(ctx, [row], linkToken)).get(row.owner_sub)!;
}
/**
 * 誰看得到單一檔案（檔案頁與檔案留言板共用；杜杜龍 2026-12-16 五種權限）：權限在看的人的順位以內，或「有連結的人」（直接打開就是有連結）；
 * 帶正確分享碼 ?t=、或被放進任何一份「我的最愛」的檔案，任何人都能看（私密除外）。看不到就擋下（403）。full＝能進整個儲存櫃。
 */
/** 這個檔案總管的檔案是不是某門課上傳的教材檔案／附件，而且目前這位會員在那門課看得到它。 */
async function courseGrantsItem(ctx: Ctx, itemId: string): Promise<boolean> {
  const { results } = await ctx.db.prepare("SELECT kind, ref_id, course_id, lesson_id FROM file_uses WHERE item_id = ? AND kind IN ('extra', 'attachment') LIMIT 3").bind(itemId).all<{ kind: string; ref_id: string; course_id: string; lesson_id: string }>().catch(() => ({ results: [] as { kind: string; ref_id: string; course_id: string; lesson_id: string }[] }));
  if (!results.length) return false;
  const { courseDetail } = await import("./course-admin.ts");
  for (const u of results) {
    const d = await courseDetail(ctx, u.course_id).catch(() => null);
    const l = d?.lessons.find((x) => x.id === u.lesson_id);
    if (u.kind === "extra" ? l?.extras?.some((x) => x.id === u.ref_id && x.url) : l?.linkUrl) return true;
  }
  return false;
}
export async function itemViewAccess(ctx: Ctx, row: LockerRow, it: Pick<ItemRow, "id" | "owner_sub" | "folder_id" | "level" | "level_rule">, linkToken = "", shareToken = ""): Promise<{ access: Access; full: boolean; viaShare?: boolean }> {
  const access = await lockerAccess(ctx, row, linkToken);
  const full = access.view;
  if (canSeeRow(access, it, true)) return { access, full };
  const priv = toLevel(it.level) === "private" || it.level === "custom"; // 自訂和私密一樣：放進我的最愛也不會放行
  // 分享碼 ?t= 已取消（杜杜龍 2026-12-17）：網址不再帶、也不再放行，看不看得到完全照檔案的「誰看得到」；舊網址後面的 ?t= 直接忽略。
  void shareToken;
  // 檔案總管的檔案不走「放進我的最愛就放行」（杜杜龍 2026-12-19）：素材看不看得到只照它自己的「誰看得到」。
  // 例外：課程上傳的教材檔案／附件（盤點收進檔案總管、預設只有管理員看得到）——在課程頁點附件會跳到這個檔案頁（杜杜龍 2026-12-21），
  // 所以「在那門課看得到這個檔案的人」也能看檔案頁（照課程原本的報名、獎銜規則）。
  if (it.owner_sub === FM_OWNER && (await courseGrantsItem(ctx, it.id))) return { access, full };
  if (it.owner_sub === FM_OWNER) return fail(403, "forbidden", fmDeniedText(it.level, !!ctx.session));
  if (!priv && (await ctx.db.prepare("SELECT 1 AS x FROM my_list_items WHERE kind = 'locker' AND ref = ? LIMIT 1").bind(it.id).first())) return { access, full };
  return fail(403, "forbidden", levelDeniedText(it.level, !!ctx.session));
}
/**
 * 單一檔案的分享碼（杜杜龍 2026-12-16）：檔案編號簽名後取前 12 碼，永久有效（搬資料夾、改名都不會變）。
 * 只發給可以編輯這個儲存櫃的人（主人、共同協作者、超級管理員）分享出去的網址；拿到連結的人只能看這一個檔案。
 */
export async function itemShareToken(env: Env, itemId: string): Promise<string | null> {
  const secret = urlSecret(env);
  return secret ? (await hmac(secret, `share|${itemId}`)).slice(0, 12) : null;
}
/** 讀儲存櫃並確認可以編輯（擁有者、共同協作者、超級管理員）；不行就擋下。 */
// ---------- 聊天檔案資料夾（杜杜龍 2026-12-18） ----------
/** 聊天傳的檔案一律放進 Line雲端頻道最上層的「聊天檔案」資料夾；資料夾固定「私密」、不能改權限、不能刪除。
 *  以編號開頭 chat- 認出它（不靠名稱，會員把別的資料夾取同名也不會混）。裡面的檔案各自有權限：會員單獨改權限、分享或搬出來，就照手動設定的為準。 */
export const CHAT_FOLDER_NAME = "聊天檔案";
export const isChatFolder = (id: string | null | undefined): boolean => !!id && id.startsWith("chat-");
export const CHAT_FOLDER_LOCKED = "「聊天檔案」資料夾固定是「私密」，不能修改權限，也不能刪除；裡面的檔案可以單獨改權限、分享或搬出來。";
export async function ensureChatFolder(db: D1Database, owner: string): Promise<string> {
  const hit = await db.prepare("SELECT id FROM locker_folders WHERE owner_sub = ? AND id LIKE 'chat-%' LIMIT 1").bind(owner).first<{ id: string }>();
  if (hit) return hit.id;
  const taken = new Set((await db.prepare("SELECT name FROM locker_folders WHERE owner_sub = ? AND parent_id = ''").bind(owner).all<{ name: string }>()).results.map((r) => r.name));
  let name = CHAT_FOLDER_NAME;
  for (let n = 2; taken.has(name) && n < 50; n++) name = `${CHAT_FOLDER_NAME}（${n}）`;
  const id = `chat-${lockerId(10)}`;
  await db.prepare("INSERT OR IGNORE INTO locker_folders (id, owner_sub, parent_id, name, created_by, level) VALUES (?, ?, '', ?, ?, 'private')").bind(id, owner, name, owner).run();
  return id;
}

export async function requireLockerEdit(ctx: Ctx, owner: string): Promise<{ row: LockerRow; access: Access; s: Session }> {
  const s = ctx.session ?? fail(401, "unauthenticated", "請先登入");
  const row = (await lockerRow(ctx.db, owner)) ?? fail(404, "not_found", "找不到這個儲存櫃");
  const access = await lockerAccess(ctx, row);
  if (!access.edit) fail(403, "forbidden", "只有儲存櫃的主人可以這樣做");
  return { row, access, s };
}

// ---------- 有期限的讀取網址 ----------

const enc = new TextEncoder();
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const hmacKeys = new Map<string, CryptoKey>(); // 同一把金鑰只匯入一次（整櫃清單一次要簽上千個分享碼）；只放匯入好的金鑰，不放還沒完成的等待
async function hmac(secret: string, data: string): Promise<string> {
  let key = hmacKeys.get(secret);
  if (!key) hmacKeys.set(secret, (key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])));
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
/** 替一段文字簽名（影片來源測試的雲端硬碟轉送網址也用）；正式站沒設定金鑰時回 null。 */
export const signText = async (env: Env, text: string): Promise<string | null> => (urlSecret(env) ? hmac(urlSecret(env), text) : null);
/** 簽章金鑰＝既有的 MEDIA_URL_SECRET；本機與測試（示範登入開著）用固定字串。正式站沒設定就不發網址。 */
const urlSecret = (env: Env) => env.MEDIA_URL_SECRET ?? (demoEnabled(env) ? "local-dev-locker" : "");
const DAY = 86400;
/**
 * 檔案的讀取網址：<img>、<video> 沒辦法帶登入憑證，所以伺服器確認「這個人可以看」之後發一個簽過名的網址。
 * 到期時間對齊整天（有效 1～2 天），同一天內網址不變，瀏覽器快取才有用。
 */
export async function rawUrl(env: Env, key: string | null, opts: { name?: string; download?: boolean } = {}): Promise<string | null> {
  const secret = urlSecret(env);
  if (!key || !secret) return null;
  const exp = Math.floor(Date.now() / 1000 / DAY) * DAY + 2 * DAY;
  const sig = await hmac(secret, `${key}|${exp}`);
  // 舊的封面檔名（沒有版本段）多帶 v=2：2026-12-19 以前同檔名蓋掉新封面、舊圖被快取住，網址變了才會拿到新圖（新封面一律換新檔名，見 freshThumbKey）。
  const v = /^blob\/[0-9a-f]{2}\/[0-9a-f]{64}\.t\.jpg$/.test(key) ? "&v=2" : "";
  return `/api/v2/locker/raw?k=${encodeURIComponent(key)}&e=${exp}&s=${sig}${v}${opts.name ? `&n=${encodeURIComponent(opts.name)}` : ""}${opts.download ? "&dl=1" : ""}`;
}
export async function verifyRawUrl(env: Env, url: URL): Promise<string | null> {
  const secret = urlSecret(env);
  const key = url.searchParams.get("k") ?? "";
  const exp = Number(url.searchParams.get("e"));
  const sig = url.searchParams.get("s") ?? "";
  if (!secret || !(/^locker\/[\w-]+\/[\w.-]+$/.test(key) || BLOB_KEY_RE.test(key)) || !Number.isInteger(exp) || exp < Date.now() / 1000) return null;
  const expected = await hmac(secret, `${key}|${exp}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? key : null;
}

export async function toItem(env: Env, r: ItemRow): Promise<LockerItem> {
  const link = r.kind === "link";
  const gj = link && !r.thumb_key ? gjIdOf(r.url) : null; // 乾淨世界：封面還沒抓回來之前，先用我們轉送的那一張
  const [url, thumbUrl, downloadUrl] = link ? [r.url ?? "", await rawUrl(env, r.thumb_key), null] : await Promise.all([rawUrl(env, r.r2_key), rawUrl(env, r.thumb_key), rawUrl(env, r.r2_key, { name: r.name, download: true })]);
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    folderId: r.folder_id,
    ownerSub: r.owner_sub,
    url: url ?? "",
    thumbUrl: thumbUrl ?? (r.kind === "image" ? url : link ? (r.ext_thumb ?? (gj ? gjThumbUrl(gj) : null)) : null),
    downloadUrl,
    mime: r.mime,
    bytes: r.bytes,
    width: r.width,
    height: r.height,
    durationSec: r.duration_sec,
    embedUrl: link ? (r.embed_url ?? null) : null,
    ...(link && r.grab ? (r.grab === "fail" ? { grab: "fail" as const, grabNote: r.grab_note ?? "" } : { grab: "doing" as const }) : {}),
    source: r.source === "upload" ? "upload" : "line",
    by: r.created_name,
    createdAt: r.created_at,
    level: toLevel(r.level),
    ftype: itemTypeOf(r),
    ...(r.cover_srv === 1 && !r.blob_hash ? { coverReady: true } : {}),
    ...(r.share_code ? { shareNo: r.share_code } : {}),
    ...(r.event_date ? { eventDate: r.event_date } : {}),
    ...(r.taken_at ? { takenAt: r.taken_at } : {}),
    ...(r.ocr_text ? { text: r.ocr_text.slice(0, 400) } : {}),
  };
}

// ---------- 統計、資料夾 ----------

const zeroCounts = (): Record<LockerKind, number> => ({ image: 0, video: 0, link: 0, file: 0 });
export async function lockerUsage(db: D1Database, owner: string): Promise<{ bytes: number; counts: Record<LockerKind, number> }> {
  const { results } = await db.prepare("SELECT kind, COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM locker_items WHERE owner_sub = ? GROUP BY kind").bind(owner).all<{ kind: LockerKind; n: number; b: number }>();
  const counts = zeroCounts();
  let bytes = 0;
  for (const r of results) {
    if (LOCKER_KINDS.includes(r.kind)) counts[r.kind] = r.n;
    bytes += r.b;
  }
  return { bytes, counts };
}

/** 讀出存著的「新檔案預設誰看得到」；沒設定或內容不對＝null（杜杜龍 2026-12-22）。 */
export function readLockerDefault(raw: string | null | undefined): LockerDefault | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { level?: unknown; rule?: unknown };
    if (!LOCKER_LEVELS.includes(v.level as LockerLevel)) return null;
    return v.level === "custom" ? { level: "custom", rule: cleanLockerRule(v.rule) } : { level: v.level as LockerLevel };
  } catch {
    return null;
  }
}
const DEF_COL: Record<LockerDefaultKind, "def_line" | "def_upload"> = { line: "def_line", upload: "def_upload" };
/** 會員在儲存櫃設定選的預設；沒設定＝null。創辦人固定權限由呼叫的地方先判斷（core/founder.ts）。 */
export async function lockerDefault(db: D1Database, owner: string, kind: LockerDefaultKind): Promise<LockerDefault | null> {
  const r = await db.prepare(`SELECT ${DEF_COL[kind]} AS v FROM lockers WHERE owner_sub = ?`).bind(owner).first<{ v: string | null }>();
  return readLockerDefault(r?.v);
}
export async function saveLockerDefault(db: D1Database, owner: string, kind: LockerDefaultKind, v: LockerDefault | null): Promise<void> {
  await db.prepare(`UPDATE lockers SET ${DEF_COL[kind]} = ? WHERE owner_sub = ?`).bind(v ? JSON.stringify(v) : null, owner).run();
}

export async function lockerInfo(ctx: Ctx, row: LockerRow, access: Access): Promise<LockerInfo> {
  const [usage, cfg, rankMap] = await Promise.all([lockerUsage(ctx.db, row.owner_sub), loadConfig(ctx.db), ranks(ctx.db)]);
  const line = readLockerDefault(row.def_line);
  const upload = readLockerDefault(row.def_upload);
  return {
    ownerSub: row.owner_sub,
    ownerName: row.owner_name,
    centerLabel: row.center_label,
    visibility: row.visibility,
    minRank: row.min_rank,
    minRankName: rankMap.get(row.min_rank)?.name ?? "",
    bytes: usage.bytes,
    ...(await quotaFor(ctx.env, ctx.db, row.owner_sub).then((q) => ({
      quotaBytes: q.source === "none" ? Math.max(1, usage.bytes) : Math.round(q.gb * 1024 * MB), // 不開放＝顯示已滿
      ...(q.unsure ? { quotaUnsure: true as const } : {}),
      // 容量明細（杜杜龍 2026-12-16：設定面板顯示「獎銜容量＋年資等級獎勵」）
      ...(q.source === "tier" && !q.unsure ? { quotaParts: { baseGb: q.baseGb ?? 0, level: q.level ?? 0, bonusGb: q.bonusGb ?? 0 } } : {}),
    }))),
    tier: access.tier,
    counts: usage.counts,
    can: { edit: access.edit, manage: access.manage },
    ...((await isFounder(ctx.db, row.owner_sub).catch(() => false)) ? { fixedLevel: FOUNDER_LOCKER_LEVEL } : {}),
    ...(access.edit ? { defaults: { ...(line ? { line } : {}), ...(upload ? { upload } : {}) } } : {}),
  };
}

export async function foldersOf(db: D1Database, owner: string): Promise<FolderRow[]> {
  return (await db.prepare("SELECT id, owner_sub, parent_id, name, slug, public, level, level_rule FROM locker_folders WHERE owner_sub = ? ORDER BY name").bind(owner).all<FolderRow>()).results;
}
/** 每個資料夾（含底下各層）有幾個檔案。 */
export async function folderCounts(db: D1Database, owner: string, folders: FolderRow[], seer: Seer = LOCKER_TIER.owner): Promise<Map<string, number>> {
  const tier = seerTier(seer);
  // 只算看的人看得到的檔案（杜杜龍 2026-12-16 五種權限）
  const { results } = await db.prepare(`SELECT folder_id AS f, COUNT(*) AS n FROM locker_items WHERE owner_sub = ? AND level IN (${levelsUpTo(tier)}) GROUP BY folder_id`).bind(owner).all<{ f: string; n: number }>();
  const own = new Map(results.map((r) => [r.f, r.n]));
  // 「自訂」的檔案：不是主人時另外逐筆看條件（主人上面已經算進去了）。
  if (tier < LOCKER_TIER.owner && typeof seer !== "number" && seer.viewer) {
    const custom = (await db.prepare("SELECT folder_id AS f, level_rule FROM locker_items WHERE owner_sub = ? AND level = 'custom' LIMIT 4000").bind(owner).all<{ f: string; level_rule: string | null }>()).results;
    for (const x of custom) if (canSeeRow(seer, { level: "custom", level_rule: x.level_rule })) own.set(x.f, (own.get(x.f) ?? 0) + 1);
  }
  const kids = new Map<string, FolderRow[]>();
  for (const f of folders) kids.set(f.parent_id, [...(kids.get(f.parent_id) ?? []), f]);
  const out = new Map<string, number>();
  const deep = (id: string, d = 0): number => {
    if (out.has(id)) return out.get(id)!;
    const n = (own.get(id) ?? 0) + (d > LOCKER_FOLDER_DEPTH_MAX + 2 ? 0 : (kids.get(id) ?? []).reduce((m, k) => m + deep(k.id, d + 1), 0));
    out.set(id, n);
    return n;
  };
  for (const f of folders) deep(f.id);
  return out;
}
export const toFolder = (f: FolderRow, counts: Map<string, number>): LockerFolder => ({ id: f.id, parentId: f.parent_id, name: f.name, count: counts.get(f.id) ?? 0, slug: f.slug || f.name, level: toLevel(f.level), ...(isChatFolder(f.id) ? { chat: true } : {}) });
/** 資料夾在第幾層（最上層＝1）。 */
export function folderDepth(folders: FolderRow[], id: string): number {
  const by = new Map(folders.map((f) => [f.id, f]));
  let d = 0;
  for (let cur = by.get(id); cur && d < 50; cur = by.get(cur.parent_id)) d++;
  return d;
}

// ---------- 存檔 ----------

export class LockerError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
const extOf = (name: string, mime: string): string => {
  const e = (/\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1] ?? "").toLowerCase();
  if (e) return e;
  const m: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "image/heic": "heic", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/mpeg": "mp3", "application/pdf": "pdf" };
  return m[mime.toLowerCase()] ?? "bin";
};
export const cleanName = (v: string): string => v.replace(/[\u0000-\u001f\u007f/\\]+/g, " ").replace(/\s+/g, " ").trim().slice(0, LOCKER_ITEM_NAME_MAX);
const IMG_EXT: Record<string, string> = { jpeg: "jpg", webp: "webp", avif: "avif" };

/** 照片：依 Line儲存櫃專屬設定壓縮（格式、畫質、長邊上限）＋產生 480 像素的小縮圖。沒有圖片轉檔服務（本機、測試）就原樣存、不做縮圖。 */
async function processImage(env: Env, data: ArrayBuffer, mime: string, cfg: { format: "jpeg" | "webp" | "avif"; quality: number; side: number }): Promise<{ data: ArrayBuffer; mime: string; width: number; height: number; thumb: ArrayBuffer | null }> {
  const same = { data, mime, width: 0, height: 0, thumb: null as ArrayBuffer | null };
  const img = env.IMAGES;
  if (!img?.info) return same;
  // 網頁上傳的照片在瀏覽器已經壓成 AVIF（轉檔服務非企業方案不吃 AVIF）：主檔照原樣存，縮圖改由伺服器自己解開再縮（杜杜龍 2026-12-15 儲存櫃讀取太慢）。
  if (realImageType(new Uint8Array(data, 0, Math.min(32, data.byteLength))) === "avif") return { ...same, thumb: await lockerThumbOf(env, data).catch(() => null) };
  try {
    const info = await img.info(new Response(data).body!);
    const w = info.width ?? 0;
    const h = info.height ?? 0;
    const scale = Math.min(1, cfg.side / Math.max(1, w, h));
    const main = await (await img.input(new Response(data).body!).transform({ width: cfg.side, height: cfg.side, fit: "scale-down", background: "#ffffff" }).output({ format: `image/${cfg.format}`, quality: cfg.quality })).response().arrayBuffer();
    const thumb = await (await img.input(new Response(data).body!).transform({ width: 480, height: 480, fit: "scale-down", background: "#ffffff" }).output({ format: "image/jpeg", quality: 72 })).response().arrayBuffer().catch(() => null);
    if (!main.byteLength) return { ...same, width: w, height: h, thumb: thumb?.byteLength ? thumb : null };
    return { data: main, mime: `image/${cfg.format}`, width: Math.round(w * scale), height: Math.round(h * scale), thumb: thumb?.byteLength ? thumb : null };
  } catch (e) {
    console.log("locker_image_failed", e instanceof Error ? e.message : String(e));
    return same;
  }
}

/** 儲存櫃照片的小縮圖（長邊 480、JPEG）；AVIF 也可以（先在伺服器解開）。做不出來回 null。 */
export async function lockerThumbOf(env: Env, data: ArrayBuffer): Promise<ArrayBuffer | null> {
  const img = env.IMAGES;
  if (!img) return null;
  const input = await transformableInput(data, 480);
  if (!input) return null;
  const out = await (await img.input(input.body).transform({ width: 480, height: 480, fit: "scale-down", background: "#ffffff" }).output({ format: "image/jpeg", quality: 72 })).response().arrayBuffer();
  return out.byteLength ? out : null;
}

/**
 * 補做舊照片的縮圖（排程每 10 分鐘一批；杜杜龍 2026-12-15 進 Line儲存櫃比其他相簿慢很多：
 * 網頁上傳的 AVIF 照片原本做不出縮圖，相簿每位會員的封面都要下載 4 張原圖）。做不出來的記成「用原圖」，不會一直重試。
 */
export async function backfillLockerThumbs(env: Env, limit = 25): Promise<number> {
  const bucket = env.MEDIA;
  if (!bucket || !env.IMAGES) return 0;
  const { results } = await env.DB.prepare("SELECT id, r2_key, blob_hash FROM locker_items WHERE kind = 'image' AND thumb_key IS NULL AND r2_key IS NOT NULL ORDER BY created_at DESC LIMIT ?").bind(limit).all<{ id: string; r2_key: string; blob_hash: string | null }>();
  let done = 0;
  for (const r of results) {
    if (await pausedNow()) break;
    let thumbKey = r.r2_key;
    try {
      const obj = await bucket.get(r.r2_key);
      const thumb = obj && obj.size <= 12 * 1024 * 1024 ? await lockerThumbOf(env, await new Response(obj.body).arrayBuffer()) : null;
      if (thumb && r.blob_hash) {
        // 本體在底層檔案庫：縮圖跟著內容走（用到同一份內容的項目一起補上）。
        if (await setBlobThumb(env, env.DB, r.blob_hash, thumb)) done++;
        continue;
      }
      if (thumb) {
        thumbKey = `${r.r2_key.replace(/\.[^./]+$/, "")}.t.jpg`;
        await bucket.put(thumbKey, thumb, { httpMetadata: { contentType: "image/jpeg" } });
        done++;
      }
    } catch (e) {
      console.log("locker_thumb_failed", r.id, e instanceof Error ? e.message : String(e));
    }
    await env.DB.prepare("UPDATE locker_items SET thumb_key = ? WHERE id = ? AND thumb_key IS NULL").bind(thumbKey, r.id).run();
  }
  return done;
}

export type NewFile = { owner: string; folderId?: string; by: { sub: string; name: string }; source: "line" | "upload"; name: string; mime: string; /** 整個檔案（照片一定要給這個才能壓縮）或資料串流（影片、大檔）二選一。 */ data?: ArrayBuffer; stream?: ReadableStream<Uint8Array>; /** 已知大小（串流時用來先檢查空間）。 */ size?: number; thumb?: ArrayBuffer | null; width?: number; height?: number; durationSec?: number; srcRef?: string; /** 影片已經照規格壓過了（網頁上傳時在瀏覽器壓好）。 */ compressed?: boolean; /** 誰看得到（杜杜龍 2026-12-16 五種權限；沒給＝我的團隊）。 */ level?: LockerLevel; /** LINE 傳來的、還在等主人按「誰看得到」。 */ pending?: boolean; /** 已經存過同一個檔案時不報錯，直接回那個檔案的編號（聊天室傳檔案用：同一個檔案傳給好幾個人只存一份）。 */ reuse?: boolean };

export const LOCKER_BODY_MAX = 20000;
/** 文字檔的內容（給搜尋用，最多 2 萬字）；不是文字檔或太大回空字串。 */
export function lockerBodyOf(mime: string, name: string, data: ArrayBuffer | undefined | null): string {
  if (!data || data.byteLength > 512 * 1024) return "";
  if (!(mime.startsWith("text/") || /\.(txt|md|csv)$/i.test(name))) return "";
  try {
    return new TextDecoder("utf-8", { fatal: false }).decode(data).replace(/^﻿/, "").replace(/\u0000/g, "").slice(0, LOCKER_BODY_MAX);
  } catch {
    return "";
  }
}

/**
 * 存一個檔案進儲存櫃：照片→壓縮＋縮圖；影片→原檔存（標記待壓縮）；其他→原樣存。
 * 先檢查單檔上限與這位會員的空間上限；同一則 LINE 訊息（srcRef）已經存過就不再存。回傳新檔案的編號（已存過回 null）。
 */
/** 重複檔案的說明文字（LINE 回覆與網頁上傳共用）。 */
/**
 * 重複時說清楚原因（杜杜龍 2026-12-16「這張課表已經和 xx 月是同一張，所以不重複儲存」）：
 * 之前那一張被認成課表／EDM（line_offers 有紀錄）就說是哪一張，否則照舊說檔名。
 */
export async function duplicateTextFor(db: D1Database, kind: LockerKind, item: { id: string; name: string }): Promise<string> {
  const o = await db
    .prepare("SELECT kind, center_label, ym, event_date FROM line_offers WHERE item_id = ? ORDER BY CASE status WHEN 'done' THEN 0 WHEN 'offer' THEN 1 ELSE 2 END, created_at DESC LIMIT 1")
    .bind(item.id)
    .first<{ kind: string; center_label: string; ym: string; event_date: string | null }>()
    .catch(() => null);
  if (o?.kind === "schedule" && /^\d{4}-\d{2}/.test(o.ym)) return `這張課表和「${o.center_label} ${o.ym.slice(0, 4)} 年 ${Number(o.ym.slice(5, 7))} 月課表」是同一張，所以不重複存。`;
  if (o?.kind === "edm") return `這張 EDM 和「${o.center_label} EDM${o.event_date ? `（活動 ${Number(o.event_date.slice(5, 7))}/${Number(o.event_date.slice(8, 10))}）` : ""}」是同一張，所以不重複存。`;
  return duplicateText(kind, item.name);
}
export const duplicateText = (kind: LockerKind, name: string) => `這個${kind === "image" ? "照片" : kind === "video" ? "影片" : "檔案"}已經存過了（「${name}」），這次不重複存。`;
/**
 * 還沒下載內容就能判斷的重複（杜杜龍 2026-12-12：大檔也要先告知重複、不處理）：影片、其他檔案＝同類型、同大小；其他檔案還要同檔名。照片要比內容，這裡不判斷。
 */
export async function sameSizeItem(db: D1Database, owner: string, kind: LockerKind, bytes: number, name: string): Promise<{ id: string; name: string } | null> {
  if (!(bytes > 0) || kind === "image" || kind === "link") return null;
  return db.prepare(`SELECT id, name FROM locker_items WHERE owner_sub = ? AND kind = ? AND bytes_before = ? ${kind === "file" ? "AND name = ?" : ""} LIMIT 1`).bind(owner, kind, bytes, ...(kind === "file" ? [name] : [])).first<{ id: string; name: string }>();
}
export async function addLockerFile(env: Env, db: D1Database, f: NewFile): Promise<string | null> {
  const bucket = env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  if (f.srcRef && (await db.prepare("SELECT 1 AS x FROM locker_items WHERE src_ref = ?").bind(f.srcRef).first())) return null;
  const app = (await loadConfig(db)).app;
  const known = f.data?.byteLength ?? f.size ?? 0;
  const { maxBytes, quota, used, unsure } = await uploadRoom(env, db, f.owner, known);
  // 重複檔案（杜杜龍 2026-12-11）：照片＝原檔內容指紋一樣；影片、其他檔案＝同類型、同大小（LINE 傳來的影片檔名每次不同，用大小判斷），
  // 其他檔案還要同檔名。同一個儲存櫃已經有就不存，丟出 duplicate 讓呼叫端告知。
  const name0 = cleanName(f.name) || "未命名";
  const kind0 = lockerKindOf(f.mime, name0);
  let hash: string | null = null;
  if (f.data) hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", f.data))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const dup = hash
    ? await db.prepare("SELECT id, name FROM locker_items WHERE owner_sub = ? AND content_hash = ? LIMIT 1").bind(f.owner, hash).first<{ id: string; name: string }>()
    : await sameSizeItem(db, f.owner, kind0, known, name0);
  if (dup && f.reuse) return dup.id;
  if (dup) throw new LockerError("duplicate", await duplicateTextFor(db, kind0, dup));
  // 預覽版先照舊存（存在會員自己的位置）：預覽版和正式站共用資料，正式站的舊程式還讀不到底層檔案庫裡的會員檔案。正式上線後這一段就不會再走到。
  if (env.PREVIEW === "1") return storeOldWay(env, db, f, { bucket, hash, name0, kind0, maxBytes, quota, used, unsure, fileMaxMb: app.lockerFileMaxMb, img: { format: app.lockerImgFormat, quality: app.lockerImgQuality, side: app.lockerImgMaxSide } });
  const id = lockerId();
  const name = name0;
  let kind = kind0;
  let mime = f.mime || "application/octet-stream";
  let before = 0;
  let width = f.width ?? 0;
  let height = f.height ?? 0;
  let thumb: ArrayBuffer | null = f.thumb ?? null;
  let outName = name;
  // 照片的拍攝日期：壓縮前從原始檔讀（杜杜龍 2026-12-16，縮圖日期第二順位）。
  const takenAt = kind0 === "image" && f.data ? exifTakenDate(f.data) : null;
  // 檔案本體一律存進底層檔案庫（杜杜龍 2026-12-19 第四批）：同一份內容全站只存一份，不同會員傳一樣的東西共用同一份（各自的空間照算）。
  // stored＝這次要存的內容（記憶體）；spare＝剛傳完但全站已經有同一份、用不到的暫存檔（登記成功後才刪）。
  let blob: BlobRow | null = null;
  let stored: ArrayBuffer | null = null;
  let spare = "";
  let tempKey = "";
  try {
    if (kind === "image" && f.data && f.data.byteLength <= IMAGE_MEM_MAX) {
      before = f.data.byteLength;
      // 別的會員存過一模一樣的原圖：直接用壓好的那一份，不用再壓一次。（檔案總管的原檔不拿來用：那是沒壓過的。）
      const twin = hash ? await db.prepare("SELECT i.mime, i.width, i.height, i.blob_hash FROM locker_items i JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.content_hash = ? AND i.kind = 'image' AND i.owner_sub != ? LIMIT 1").bind(hash, FM_OWNER).first<{ mime: string; width: number; height: number; blob_hash: string }>() : null;
      if (twin) {
        blob = await blobRow(db, twin.blob_hash);
        if (blob) [mime, width, height] = [twin.mime, twin.width || width, twin.height || height];
      }
      if (!blob) {
        const p = await processImage(env, f.data, mime, { format: app.lockerImgFormat, quality: app.lockerImgQuality, side: app.lockerImgMaxSide });
        // 壓完沒有比較小、格式也沒變就維持原檔。
        const use = p.mime !== mime || p.data.byteLength < f.data.byteLength ? p : { ...p, data: f.data, mime };
        mime = use.mime;
        width = use.width || width;
        height = use.height || height;
        thumb = p.thumb ?? thumb;
        stored = use.data;
        blob = await putBlobData(bucket, db, stored, mime, f.by.sub);
      }
      const ext = IMG_EXT[mime.replace("image/", "")] ?? extOf(name, mime);
      outName = /\.[A-Za-z0-9]{2,5}$/.test(name) ? name.replace(/\.[A-Za-z0-9]{2,5}$/, `.${ext}`) : `${name}.${ext}`;
    } else {
      if (kind === "image") kind = "file"; // 太大、放不進記憶體的照片：當成一般檔案原樣存
      if (f.data) {
        stored = f.data;
        blob = await putBlobData(bucket, db, stored, mime, f.by.sub);
      } else if (f.stream) {
        tempKey = `${blobTempDir(f.owner)}/${id}.${extOf(name, mime).replace(/[^\w]/g, "") || "bin"}`;
        await streamToR2(bucket, tempKey, f.stream, mime, Math.min(maxBytes, quota > 0 ? Math.max(0, quota - used) : maxBytes));
        const got = (await adoptBlob(bucket, db, tempKey, mime, f.by.sub)) ?? fail(400, "invalid_request", "檔案沒有存好，請再傳一次");
        blob = got.row;
        spare = got.spare;
        hash = blob.hash;
      } else fail(400, "invalid_request", "沒有檔案內容");
      before = blob!.bytes;
    }
  } catch (e) {
    if (tempKey) await dropSpare(bucket, db, tempKey);
    if (blob) await releaseBlob(env, db, blob.hash);
    return storeFailed(e, app.lockerFileMaxMb, unsure);
  }
  let cur: BlobRow = blob!;
  // 縮圖跟著內容走（同一份內容共用一張）；這份內容還沒有縮圖才存。
  if (thumb && thumb.byteLength && kind !== "file" && !cur.thumb_key) await setBlobThumb(env, db, cur.hash, thumb).catch(() => null);
  // 「從檔案庫那一列帶出來再寫入」是同一句 SQL：那份內容剛好在這一瞬間被刪掉的話，這句不會寫入（下面補救），不會出現指到不存在檔案的項目。
  const insert = () =>
    db
      .prepare(
        `INSERT OR IGNORE INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, bytes_before, width, height, duration_sec, compress, source, src_ref, created_by, created_name, content_hash, body, taken_at, level, level_pending, blob_hash)
         SELECT ?1, ?2, ?3, ?4, ?5, b.r2_key, b.thumb_key, ?6, b.bytes, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, b.hash FROM file_blobs b WHERE b.hash = ?21`,
      )
      .bind(id, f.owner, f.folderId ?? "", kind, outName, mime, before, width, height, Math.max(0, Math.round(f.durationSec ?? 0)), kind === "video" && !f.compressed ? "pending" : "", f.source, f.srcRef ?? null, f.by.sub, f.by.name.slice(0, 50), hash, kind === "file" ? lockerBodyOf(mime, outName, f.data) : "", takenAt, f.level ?? LOCKER_LEVEL_DEFAULT, f.pending ? 1 : 0, cur.hash)
      .run();
  let res = await insert();
  if (!res.meta?.changes && !(await blobRow(db, cur.hash))) {
    // 極少見：別人剛好在這一瞬間刪掉了全站最後一份。用手上的內容補回去再寫一次。
    const again = stored ? await putBlobData(bucket, db, stored, mime, f.by.sub) : spare ? await reviveBlob(db, { hash: cur.hash, spare, bytes: cur.bytes, mime, by: f.by.sub }) : null;
    if (!again) throw new LockerError("retry", "檔案沒有存好，請再傳一次");
    cur = again;
    if (thumb && thumb.byteLength && kind !== "file" && !cur.thumb_key) await setBlobThumb(env, db, cur.hash, thumb).catch(() => null);
    res = await insert();
  }
  if (spare) await dropSpare(bucket, db, spare);
  if (!res.meta?.changes) {
    // 同一則訊息剛好同時處理兩次：後到的不留（那份內容沒有別人在用才會真的刪）。
    await releaseBlob(env, db, cur.hash);
    return null;
  }
  return id;
}

/** 舊的存法（檔案存在會員自己的位置 `locker/會員/…`，不進底層檔案庫）。只有預覽版用，見 addLockerFile 裡的說明；檔案總管與雲頻道共用檔案庫正式上線、確認沒問題後可以刪掉。 */
async function storeOldWay(env: Env, db: D1Database, f: NewFile, c: { bucket: NonNullable<Env["MEDIA"]>; hash: string | null; name0: string; kind0: LockerKind; maxBytes: number; quota: number; used: number; unsure: boolean; fileMaxMb: number; img: { format: "avif" | "webp" | "jpeg"; quality: number; side: number } }): Promise<string | null> {
  const { bucket, hash, name0, kind0, maxBytes, quota, used } = c;
  const app = { lockerFileMaxMb: c.fileMaxMb, lockerImgFormat: c.img.format, lockerImgQuality: c.img.quality, lockerImgMaxSide: c.img.side };
  const id = lockerId();
  const name = name0;
  let kind = kind0;
  let mime = f.mime || "application/octet-stream";
  let bytes = 0;
  let before = 0;
  let width = f.width ?? 0;
  let height = f.height ?? 0;
  let thumb: ArrayBuffer | null = f.thumb ?? null;
  let key = "";
  let outName = name;
  // 照片的拍攝日期：壓縮前從原始檔讀（杜杜龍 2026-12-16，縮圖日期第二順位）。
  const takenAt = kind0 === "image" && f.data ? exifTakenDate(f.data) : null;
  const dir = `locker/${f.owner.replace(/[^\w-]/g, "_")}`;
  try {
    if (kind === "image" && f.data && f.data.byteLength <= IMAGE_MEM_MAX) {
      before = f.data.byteLength;
      const p = await processImage(env, f.data, mime, { format: app.lockerImgFormat, quality: app.lockerImgQuality, side: app.lockerImgMaxSide });
      // 壓完沒有比較小、格式也沒變就維持原檔。
      const use = p.mime !== mime || p.data.byteLength < f.data.byteLength ? p : { ...p, data: f.data, mime };
      mime = use.mime;
      width = use.width || width;
      height = use.height || height;
      thumb = p.thumb ?? thumb;
      const ext = IMG_EXT[mime.replace("image/", "")] ?? extOf(name, mime);
      outName = /\.[A-Za-z0-9]{2,5}$/.test(name) ? name.replace(/\.[A-Za-z0-9]{2,5}$/, `.${ext}`) : `${name}.${ext}`;
      key = `${dir}/${id}.${ext}`;
      await bucket.put(key, use.data, { httpMetadata: { contentType: mime } });
      bytes = use.data.byteLength;
    } else {
      if (kind === "image") kind = "file"; // 太大、放不進記憶體的照片：當成一般檔案原樣存
      key = `${dir}/${id}.${extOf(name, mime).replace(/[^\w]/g, "") || "bin"}`;
      if (f.data) {
        await bucket.put(key, f.data, { httpMetadata: { contentType: mime } });
        bytes = f.data.byteLength;
      } else if (f.stream) {
        bytes = await streamToR2(bucket, key, f.stream, mime, Math.min(maxBytes, quota > 0 ? Math.max(0, quota - used) : maxBytes));
      } else fail(400, "invalid_request", "沒有檔案內容");
      before = bytes;
    }
  } catch (e) {
    if (key) await bucket.delete(key).catch(() => undefined);
    return storeFailed(e, app.lockerFileMaxMb, c.unsure);
  }
  let thumbKey: string | null = null;
  if (thumb && thumb.byteLength && kind !== "file") {
    thumbKey = `${dir}/${id}.t.jpg`;
    await bucket.put(thumbKey, thumb, { httpMetadata: { contentType: "image/jpeg" } }).catch(() => (thumbKey = null));
    if (thumbKey) bytes += thumb.byteLength;
  }
  const res = await db
    .prepare("INSERT OR IGNORE INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, bytes_before, width, height, duration_sec, compress, source, src_ref, created_by, created_name, content_hash, body, taken_at, level, level_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, f.owner, f.folderId ?? "", kind, outName, key, thumbKey, mime, bytes, before, width, height, Math.max(0, Math.round(f.durationSec ?? 0)), kind === "video" && !f.compressed ? "pending" : "", f.source, f.srcRef ?? null, f.by.sub, f.by.name.slice(0, 50), hash, kind === "file" ? lockerBodyOf(mime, outName, f.data) : "", takenAt, f.level ?? LOCKER_LEVEL_DEFAULT, f.pending ? 1 : 0)
    .run();
  if (!res.meta?.changes) {
    // 同一則訊息剛好同時處理兩次：後到的把檔案清掉。
    await Promise.all([bucket.delete(key).catch(() => undefined), thumbKey ? bucket.delete(thumbKey).catch(() => undefined) : null]);
    return null;
  }
  return id;}

// ---------- 大檔分段上傳（杜杜龍 2026-12-16「可否加大上限？」） ----------
// Cloudflare 一次請求最多 100MB，所以超過 LOCKER_CHUNK_MB 的檔案由網頁切成一段一段傳：開始 → 每段 → 完成。單檔上限＝「Line儲存櫃設定」的 lockerFileMaxMb。
export const LOCKER_CHUNK_MB = 40;
const lockerDir = (owner: string) => `locker/${owner.replace(/[^\w-]/g, "_")}`;
/** 分段上傳的檔案位置一定要在這個人的儲存櫃資料夾裡（防止寫到別人的檔案）；回傳檔案編號。 */
function uploadIdOf(owner: string, key: string): string {
  // 新的上傳傳到底層檔案庫的暫存位置（blob/up/會員/…）；舊的位置（locker/會員/…）留著，更新當下正在傳的檔案才接得完。
  const m = new RegExp(`^(?:${lockerDir(owner)}|${blobTempDir(owner)})/([\\w-]{6,40})\\.\\w{1,8}$`).exec(key);
  return m?.[1] ?? fail(400, "invalid_upload", "上傳參數不正確");
}
/**
 * 這個檔案放不放得下（資格、單檔上限、剩餘空間）；放不下就丟錯。quota＝0 是不擋。
 * 會員中心這次沒有回答就請他稍後再試（busy；LINE 收到的，line.ts 的 processLineInbox 會留到下一輪再存），不可以說成獎銜不能用。
 * 只有年資獎勵不知道（unsure）時，用一定有的基本容量算：放得下就照樣存，放不下才請他稍後再試。
 * received＝檔案已經收到了（大檔分段上傳的最後一步，開始時已經檢查過；視頻號下載好之後）：查不到就不擋、只看單檔上限，不可以因此把整支檔案丟掉。
 * 回傳的 unsure＝剩餘空間比單檔上限小、而且年資獎勵還不知道：邊存邊擋下來時，可能只是少算了年資獎勵。
 */
export async function uploadRoom(env: Env, db: D1Database, owner: string, size: number, received = false): Promise<{ maxBytes: number; maxMb: number; quota: number; quotaGb: number; used: number; unsure: boolean }> {
  const app = (await loadConfig(db)).app;
  const q = await quotaFor(env, db, owner);
  if (q.source === "unknown" && !received) return busy();
  if (q.source === "none") throw new LockerError("quota", "你的獎銜目前沒有對應的儲存櫃容量，暫時不能存檔");
  const quota = q.unsure && received ? 0 : Math.round(q.gb * 1024 * MB);
  const maxBytes = app.lockerFileMaxMb * MB;
  if (size > maxBytes) throw new LockerError("too_large", `檔案超過單檔上限 ${app.lockerFileMaxMb}MB`);
  const used = (await lockerUsage(db, owner)).bytes;
  if (quota > 0 && used + size > quota) {
    if (q.unsure) return busy();
    throw new LockerError("quota", `儲存櫃空間已滿（上限 ${q.gb}GB）`);
  }
  return { maxBytes, maxMb: app.lockerFileMaxMb, quota, quotaGb: q.gb, used, unsure: !!q.unsure && quota > 0 && quota - used < maxBytes };
}
/** 邊存邊發現太大（不知道檔案大小時）：可能只是少算了年資獎勵的，請他稍後再試；超過單檔上限的等再久也存不了，照實說。 */
function storeFailed(e: unknown, maxMb: number, unsure: boolean): never {
  if (!(e instanceof ImportError)) throw e;
  if (e.code !== "file_too_large") throw new LockerError(e.code, e.message);
  if (unsure) return busy();
  throw new LockerError("too_large", `檔案超過上限（單檔 ${maxMb}MB，或儲存櫃空間已滿）`);
}
/** 開始分段上傳：先檢查單檔上限、剩餘空間、是不是重複，再開一個分段上傳。 */
export async function startLockerUpload(env: Env, db: D1Database, f: { owner: string; name: string; mime: string; size: number; /** 已經存過就回那個檔案的編號（id），不開新的上傳。 */ reuse?: boolean }): Promise<{ key: string; uploadId: string; chunkBytes: number; id?: string }> {
  const bucket = env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  if (!(f.size > 0)) fail(400, "invalid_upload", "上傳參數不正確");
  await uploadRoom(env, db, f.owner, f.size);
  const name = cleanName(f.name) || "未命名";
  const kind = lockerKindOf(f.mime, name);
  const dup = await sameSizeItem(db, f.owner, kind, f.size, name);
  if (dup && f.reuse) return { key: "", uploadId: "", chunkBytes: 0, id: dup.id };
  if (dup) throw new LockerError("duplicate", await duplicateTextFor(db, kind, dup));
  const mime = f.mime || "application/octet-stream";
  const key = `${env.PREVIEW === "1" ? lockerDir(f.owner) : blobTempDir(f.owner)}/${lockerId()}.${extOf(name, mime).replace(/[^\w]/g, "") || "bin"}`;
  const up = await bucket.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
  return { key, uploadId: up.uploadId, chunkBytes: LOCKER_CHUNK_MB * MB };
}
export async function putLockerUploadPart(env: Env, owner: string, key: string, uploadId: string, part: number, data: ArrayBuffer): Promise<{ partNumber: number; etag: string }> {
  const bucket = env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  uploadIdOf(owner, key);
  if (!uploadId || !Number.isInteger(part) || part < 1 || part > 1000 || data.byteLength > 60 * MB) fail(400, "invalid_upload", "上傳參數不正確");
  return bucket.resumeMultipartUpload(key, uploadId).uploadPart(part, data);
}
/** 完成分段上傳：合併各段，用實際大小再檢查一次上限與空間（超過就刪掉），然後登記成儲存櫃的檔案。大檔照片當成一般檔案原樣存。 */
export async function finishLockerUpload(env: Env, db: D1Database, f: Omit<NewFile, "data" | "stream" | "size" | "thumb" | "srcRef" | "pending"> & { key: string; uploadId: string; parts: { partNumber: number; etag: string }[] }): Promise<string> {
  const bucket = env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  const id = uploadIdOf(f.owner, f.key);
  if (!f.uploadId || !f.parts.length || f.parts.length > 1000) fail(400, "invalid_upload", "上傳參數不正確");
  await bucket.resumeMultipartUpload(f.key, f.uploadId).complete(f.parts.map((x) => ({ partNumber: Number(x.partNumber), etag: String(x.etag) })));
  try {
    const bytes = (await bucket.head(f.key))?.size ?? fail(400, "invalid_upload", "上傳沒有完成，請再試一次");
    await uploadRoom(env, db, f.owner, bytes, true);
    const name = cleanName(f.name) || "未命名";
    const mime = f.mime || "application/octet-stream";
    const kind0 = lockerKindOf(mime, name);
    const kind = kind0 === "image" ? "file" : kind0;
    const cols = [id, f.owner, f.folderId ?? "", kind, name, mime, f.width ?? 0, f.height ?? 0, Math.max(0, Math.round(f.durationSec ?? 0)), kind === "video" && !f.compressed ? "pending" : "", f.source, f.by.sub, f.by.name.slice(0, 50), f.level ?? LOCKER_LEVEL_DEFAULT] as const;
    if (!f.key.startsWith("blob/up/")) {
      // 更新前就開始傳的檔案：照舊存在會員自己的位置。
      await db
        .prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, bytes_before, width, height, duration_sec, compress, source, src_ref, created_by, created_name, content_hash, body, taken_at, level, level_pending) VALUES (?1, ?2, ?3, ?4, ?5, ?15, NULL, ?6, ?16, ?16, ?7, ?8, ?9, ?10, ?11, NULL, ?12, ?13, NULL, '', NULL, ?14, 0)")
        .bind(...cols, f.key, bytes)
        .run();
      return id;
    }
    // 收進底層檔案庫（杜杜龍 2026-12-19 第四批）：全站已經有同一份內容就共用那一份，剛傳的這份登記成功後刪掉。
    const got = (await adoptBlob(bucket, db, f.key, mime, f.by.sub)) ?? fail(400, "invalid_upload", "上傳沒有完成，請再試一次");
    const insert = (hash: string) =>
      db
        .prepare(
          `INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, bytes_before, width, height, duration_sec, compress, source, src_ref, created_by, created_name, content_hash, body, taken_at, level, level_pending, blob_hash)
           SELECT ?1, ?2, ?3, ?4, ?5, b.r2_key, b.thumb_key, ?6, b.bytes, b.bytes, ?7, ?8, ?9, ?10, ?11, NULL, ?12, ?13, b.hash, '', NULL, ?14, 0, b.hash FROM file_blobs b WHERE b.hash = ?15`,
        )
        .bind(...cols, hash)
        .run();
    let res = await insert(got.row.hash);
    if (!res.meta?.changes && got.spare && (await reviveBlob(db, { hash: got.row.hash, spare: got.spare, bytes: bytes, mime, by: f.by.sub }))) res = await insert(got.row.hash); // 極少見：全站最後一份剛好在這一瞬間被刪掉，用剛傳的這份補回去
    if (got.spare) await dropSpare(bucket, db, got.spare);
    if (!res.meta?.changes) fail(400, "invalid_upload", "上傳沒有完成，請再試一次");
    return id;
  } catch (e) {
    if (f.key.startsWith("blob/up/")) await dropSpare(bucket, db, f.key);
    else await bucket.delete(f.key).catch(() => undefined);
    throw e;
  }
}

/** 讀網頁標題用的對外連線（測試時可以換掉）。 */
let linkFetcher: typeof fetch = (...a) => fetch(...a);
export const setLockerFetch = (f: typeof fetch | null) => void (linkFetcher = f ?? ((...a) => fetch(...a)));

/** YouTube 影片的標題（官方 oEmbed）與長度（從影片頁讀，YouTube 沒有免金鑰的官方做法，讀不到回 0）。 */
export async function youtubeInfo(id: string): Promise<{ title: string; seconds: number }> {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const opt = { signal: AbortSignal.timeout(6000), headers: { "accept-language": "zh-TW,zh;q=0.9" } };
  const [meta, page] = await Promise.all([
    linkFetcher(`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`, opt).then((r) => (r.ok ? (r.json() as Promise<{ title?: string }>) : null)).catch(() => null),
    linkFetcher(watch, opt).then((r) => (r.ok ? r.text() : "")).catch(() => ""),
  ]);
  const sec = Number(/"lengthSeconds":"(\d{1,6})"/.exec(page)?.[1] ?? 0);
  return { title: typeof meta?.title === "string" ? meta.title : "", seconds: sec > 0 && sec < 48 * 3600 ? sec : 0 };
}

/** 存一個網址連結。名稱沒給就試著讀網頁標題，讀不到用網域。 */
export async function addLockerLink(db: D1Database, o: { owner: string; folderId?: string; by: { sub: string; name: string }; source: "line" | "upload"; url: string; name?: string; srcRef?: string; level?: LockerLevel; pending?: boolean }): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(o.url);
  } catch {
    throw new LockerError("bad_url", "網址格式不正確");
  }
  if (!/^https?:$/.test(u.protocol)) throw new LockerError("bad_url", "只能存 http 或 https 開頭的網址");
  // 乾淨世界的影片（杜杜龍 2026-12-23，和 YouTube 一樣自動判斷）：短網址換成正式網址再存，才能在站內播放、認得出重複。連不上就先照原網址存。
  const gj = await gjOfUrl(db, u.href).catch(() => null);
  if (gj) u = new URL(gjWatchUrl(gj.id));
  if (o.srcRef && (await db.prepare("SELECT 1 AS x FROM locker_items WHERE src_ref = ?").bind(o.srcRef).first())) return null;
  const same = await db.prepare("SELECT name FROM locker_items WHERE owner_sub = ? AND (kind = 'link' OR grab = 'done') AND url = ? LIMIT 1").bind(o.owner, u.href.slice(0, 2000)).first<{ name: string }>();
  if (same) throw new LockerError("duplicate", `這個連結已經存過了（「${same.name}」），這次不重複存。`);
  let name = cleanName(o.name ?? "");
  if (!name && isSphUrl(u.href)) name = "視頻號影片"; // 視頻號的網頁讀不到標題；下載成影片後換成影片標題（core/locker-grab.ts 的 SPH_NAME）
  // YouTube 影片（杜杜龍 2026-12-16）：標題用 YouTube 官方的影片資訊（不公開的影片也讀得到），順便試著讀影片長度（讀不到就不顯示）。
  const yt = lockerYoutubeId({ kind: "link", url: u.href });
  const ytInfo = yt ? await youtubeInfo(yt).catch(() => null) : null;
  if (!name && (ytInfo?.title || gj?.title)) name = cleanName(ytInfo?.title || gj!.title);
  if (!name && isPublicHost(u)) name = cleanName(((await fetchLinkTitle(u, linkFetcher).catch(() => null)) ?? "").replace(/\s*-\s*YouTube\s*$/i, ""));
  if (!name) name = u.hostname.replace(/^www\./, "");
  const id = lockerId();
  const res = await db
    .prepare("INSERT OR IGNORE INTO locker_items (id, owner_sub, folder_id, kind, name, url, source, src_ref, created_by, created_name, level, level_pending, duration_sec, embed_url, width, height) VALUES (?, ?, ?, 'link', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, o.owner, o.folderId ?? "", name, u.href.slice(0, 2000), o.source, o.srcRef ?? null, o.by.sub, o.by.name.slice(0, 50), o.level ?? LOCKER_LEVEL_DEFAULT, o.pending ? 1 : 0, ytInfo?.seconds ?? Math.round(gj?.seconds ?? 0), gj ? gjEmbedUrl(gj.id) : null, gj?.width ?? 0, gj?.height ?? 0)
    .run();
  if (!res.meta?.changes) return null;
  // 分類（兩邊共用，杜杜龍 2026-12-19）：網址看得出來的直接定；社群媒體、Canva 交給背景看內容（core/link-type.ts）。
  await db.batch(linkStartStmts(db, id, u.href)).catch(() => undefined);
  return id;
}

/** 刪除檔案（連同雲端儲存裡的主檔與縮圖）。 */
export async function deleteItems(env: Env, db: D1Database, rows: { id: string; r2_key: string | null; thumb_key: string | null }[]): Promise<void> {
  for (const r of rows) {
    // 檔案本體放在底層檔案庫的（blob_hash 有值，杜杜龍 2026-12-19）：可能還有別的項目、舊版、回收桶在用，只能「放掉」，數到沒人用才會真的刪。
    const blob = (await db.prepare("SELECT blob_hash FROM locker_items WHERE id = ?").bind(r.id).first<{ blob_hash: string | null }>().catch(() => null))?.blob_hash ?? null;
    await db.prepare("DELETE FROM locker_items WHERE id = ?").bind(r.id).run();
    // 逐字稿一起刪（杜杜龍 2026-12-16）
    await db.batch([db.prepare("DELETE FROM locker_transcripts WHERE item_id = ?").bind(r.id), db.prepare("DELETE FROM locker_transcript_parts WHERE item_id = ?").bind(r.id)]).catch(() => undefined);
    // 還沒轉完的聲音段也一起刪（YouTube 影片的逐字稿用；杜杜龍 2026-12-17）
    const audio = await db.prepare("SELECT r2_key FROM locker_transcript_audio WHERE item_id = ?").bind(r.id).all<{ r2_key: string }>().catch(() => ({ results: [] as { r2_key: string }[] }));
    // 聲音段可能直接指著檔案本體（MP3 不另外切檔）；本體在底層檔案庫的絕不在這裡刪（交給下面的 releaseBlob）。
    if (env.MEDIA) for (const a of audio.results) if (!a.r2_key.startsWith("blob/")) await env.MEDIA.delete(a.r2_key).catch(() => undefined);
    await db.prepare("DELETE FROM locker_transcript_audio WHERE item_id = ?").bind(r.id).run().catch(() => undefined);
    if (blob) {
      await releaseBlob(env, db, blob);
      // 以前另外存在會員位置的縮圖（不是跟著內容走的那一張）一起刪。
      if (env.MEDIA && r.thumb_key && !r.thumb_key.startsWith("blob/")) await env.MEDIA.delete(r.thumb_key).catch(() => undefined);
    } else if (env.MEDIA) for (const k of [r.r2_key, r.thumb_key]) if (k && !k.startsWith("blob/")) await env.MEDIA.delete(k).catch(() => undefined);
  }
}

/**
 * 還有哪些會員的儲存櫃也存了一樣的東西（杜杜龍 2026-12-12：LINE 回覆要提醒，但照樣存）。回傳他們的本名（最多 5 位）。
 * 判斷方式和「重複檔案」一樣：照片、文字＝內容一模一樣；影片＝大小一樣；其他檔案＝檔名＋大小一樣；連結＝網址一樣。
 * 儲存櫃設成「只有自己看」或「有連結才能看」的會員不列出（不洩漏他存了什麼）。
 */
export async function sameElsewhere(db: D1Database, itemId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT l.owner_name AS name FROM locker_items me
       JOIN locker_items o ON o.owner_sub != me.owner_sub AND o.kind = me.kind AND (
         (me.content_hash IS NOT NULL AND me.content_hash != '' AND o.content_hash = me.content_hash)
         OR (me.kind = 'link' AND o.url = me.url)
         OR (me.kind IN ('video', 'file') AND (me.content_hash IS NULL OR me.content_hash = '') AND me.bytes_before > 0 AND o.bytes_before = me.bytes_before AND (me.kind = 'video' OR o.name = me.name)))
       JOIN lockers l ON l.owner_sub = o.owner_sub
       WHERE me.id = ? AND l.owner_name != '' LIMIT 5`,
    )
    .bind(itemId)
    .all<{ name: string }>();
  return results.map((r) => r.name);
}

// ---------- 網址路徑（/album/Line儲存櫃/會員/資料夾…） ----------

export const lockerSlugOf = (row: { slug: string; owner_name: string }) => row.slug || cleanSlug(row.owner_name) || "member";
export const folderSlugOf = (f: { slug: string; name: string; id: string }) => f.slug || cleanSlug(f.name) || f.id;
/** 「Line儲存櫃」相簿的網址路徑（算不出來回 null）。 */
export async function lockerRootPath(db: D1Database): Promise<string | null> {
  const root = await lockerRootAlbum(db, false);
  return root ? customAlbumPath(db, root) : null;
}
/** 某個資料夾一路往上的網址路徑（含會員的儲存櫃；rootPath 算不出來回 null）。 */
export function folderPath(base: string | null, folders: FolderRow[], id: string): string | null {
  if (base === null) return null;
  const by = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  for (let f = by.get(id), i = 0; f && i < 30; f = by.get(f.parent_id), i++) parts.unshift(folderSlugOf(f));
  return [base, ...parts].join("/");
}

// ---------- 掛進「檔案與相簿」 ----------

/** 「檔案與相簿」裡名叫「Line儲存櫃」的自建相簿（杜杜龍自己建的那一個；沒有就建一個放在首頁）。回傳它的編號。 */
export async function lockerRootAlbum(db: D1Database, create: boolean): Promise<string | null> {
  const hit = await db.prepare("SELECT id FROM custom_albums WHERE name = ? AND parent = '' ORDER BY created_at LIMIT 1").bind(LOCKER_NAME).first<{ id: string }>();
  if (hit) return hit.id;
  const any = await db.prepare("SELECT id FROM custom_albums WHERE name = ? ORDER BY created_at LIMIT 1").bind(LOCKER_NAME).first<{ id: string }>();
  if (any) return any.id;
  if (!create) return null;
  const id = lockerId(12);
  await db.prepare("INSERT INTO custom_albums (id, parent, name) VALUES (?, '', ?)").bind(id, LOCKER_NAME).run();
  return id;
}

/**
 * 每位會員的儲存櫃＝「檔案與相簿 › Line儲存櫃」底下的一個資料夾（名稱＝真實姓名）。
 * 看的人可以進去的才有縮圖；只限同中心／指定獎銜而進不去的顯示鎖頭與原因；「不公開」「要有連結」的不列出來。
 */
export async function lockerAlbumFolders(ctx: Ctx): Promise<AlbumFolder[]> {
  const { results: rows } = await ctx.db.prepare("SELECT * FROM lockers").all<LockerRow>();
  if (!rows.length) return [];
  const root = await lockerRootAlbum(ctx.db, false);
  if (!root) return [];
  const statSql = (tier: number) => {
    const cond = `AND i.level IN (${levelsUpTo(tier)})`;
    return `SELECT owner_sub AS o, COUNT(*) AS n, (SELECT GROUP_CONCAT(k, '|') FROM (SELECT COALESCE(x.thumb_key, x.r2_key) AS k FROM locker_items x WHERE x.owner_sub = i.owner_sub AND x.kind = 'image' ${cond.replace(/i\./g, "x.")} ORDER BY x.created_at DESC LIMIT 4)) AS thumbs FROM locker_items i WHERE 1 = 1 ${cond} GROUP BY owner_sub`;
  };
  type St = { o: string; n: number; thumbs: string | null };
  const access = await accessMany(ctx, rows);
  // 數量與縮圖只算看的人看得到的（杜杜龍 2026-12-16 五種權限）；一個都看不到＝鎖頭。
  const tiers = [...new Set([...access.values()].map((a) => a.tier))];
  const byTier = new Map(await Promise.all(tiers.map(async (t) => [t, new Map((await ctx.db.prepare(statSql(t)).all<St>()).results.map((r) => [r.o, r]))] as const)));
  const out: AlbumFolder[] = [];
  for (const r of rows) {
    const a = access.get(r.owner_sub)!;
    const st = byTier.get(a.tier)?.get(r.owner_sub);
    const open = a.view && !!st?.n;
    const thumbs = open && st?.thumbs ? (await Promise.all(st.thumbs.split("|").map((k) => rawUrl(ctx.env, k)))).filter((x): x is string => !!x) : [];
    out.push({ id: `locker:${r.owner_sub}`, kind: "locker", key: r.owner_sub, title: r.owner_name, urlName: r.slug || r.owner_name, subtitle: r.center_label || undefined, groupId: "album", parent: `album:${root}`, count: open ? (st?.n ?? 0) : 0, thumb: thumbs[0] ?? null, thumbs, locked: !open, ...(open ? {} : { lockReason: ctx.session ? "目前沒有開放給你看的檔案" : "登入後可以看到更多" }), canEdit: a.edit });
  }
  return out;
}

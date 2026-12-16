import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
/**
 * Line儲存櫃的共用核心（杜杜龍 2026-12-11，規則見 docs/rules/line-locker.md）：
 * 誰可以看／編輯、存檔（照片收到就壓縮、影片與檔案邊讀邊存）、有期限的讀取網址、列出資料夾與檔案、掛進「檔案與相簿」。
 * LINE 收訊與綁定在 ../line.ts；網址在 ../routes/locker.ts。
 */
import { FOUNDER_ROLE } from "./founder.ts";
import { exifTakenDate } from "./exif-date.ts";
import { DEMO_MEMBERS, LOCKER_FOLDER_DEPTH_MAX, LOCKER_ITEM_NAME_MAX, LOCKER_KINDS, LOCKER_NAME, LOCKER_VIEW_ALL_RANK, lockerKindOf, type AlbumFolder, type LockerFolder, type LockerInfo, type LockerItem, type LockerKind, type LockerVisibility } from "../contract.ts";
import { centerKey } from "../central.ts";
import { lookupCenterLabels, lookupDisplayName, lookupLegalNames, lookupSharerRank } from "../central-lookups.ts";
import type { D1Database, Env } from "../d1.ts";
import { fetchLinkTitle, isPublicHost } from "../link-title.ts";
import { ImportError, streamToR2 } from "../material-files.ts";
import { cleanSlug, customAlbumPath } from "./album-paths.ts";
import { loadConfig } from "../ui-config.ts";
import { quotaFor } from "./locker-quota.ts";
import { teamRelated } from "../central-team.ts";
import { realImageType, transformableInput } from "../thumb-store.ts";
import { type Ctx, type Session, demoEnabled, eligibilityFor, fail, randomToken, ranks } from "./base.ts";

export type LockerRow = { owner_sub: string; owner_name: string; slug: string; center_key: string | null; center_label: string; visibility: LockerVisibility; min_rank: string; link_token: string; invite_token: string; created_at: string; /** 會員確認過自己的會員編號了沒（1＝確認過）。 */ code_ok?: number };
export type ItemRow = { id: string; owner_sub: string; folder_id: string; kind: LockerKind; name: string; r2_key: string | null; thumb_key: string | null; url: string | null; mime: string; bytes: number; bytes_before: number; width: number; height: number; duration_sec: number; compress: string; source: string; created_by: string | null; created_name: string; created_at: string; ocr_text?: string; event_date?: string | null; taken_at?: string | null; public?: number; share_no?: string | null; share_code?: string | null };
export type FolderRow = { id: string; owner_sub: string; parent_id: string; name: string; slug: string; public?: number };
/**
 * 「公開給所有會員」的資料夾（自己設成公開，或上面任何一層是公開的）。
 * min＝2：只算「完全公開（訪客也能看）」的資料夾（杜杜龍 2026-12-12；public 欄位 0 不公開、1 所有會員、2 完全公開）。
 */
export function publicFolderIds(folders: FolderRow[], min = 1): Set<string> {
  const by = new Map(folders.map((f) => [f.id, f]));
  const out = new Set<string>();
  for (const f of folders) for (let x: FolderRow | undefined = f, i = 0; x && i < 30; x = by.get(x.parent_id), i++) if ((x.public ?? 0) >= min) (out.add(f.id), (i = 99));
  return out;
}
export const ITEM_COLS = "id, owner_sub, folder_id, kind, name, r2_key, thumb_key, url, mime, bytes, bytes_before, width, height, duration_sec, compress, source, created_by, created_name, created_at, ocr_text, event_date, taken_at, public, share_no, share_code";
const ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
export const lockerId = (n = 10): string => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ID_CHARS[b % ID_CHARS.length]).join("");
const MB = 1024 * 1024;
/** 照片整張放進記憶體壓縮的上限；更大的當成一般檔案原樣存。 */
const IMAGE_MEM_MAX = 40 * MB;

// ---------- 會員的基本資料（真實姓名、中心、獎銜） ----------

export type MemberFacts = { name: string; centerKey: string | null; centerLabel: string; rankCode: string | null };
/** 用會員編號向會員中心查：真實姓名（只用本名，杜杜龍 2026-12-12；沒填顯示「（未填本名）」）、中心、獎銜代碼。示範會員直接用內建資料。只在記憶體用，獎銜不存資料庫。 */
export async function memberFacts(env: Env, sub: string, nickname = ""): Promise<MemberFacts> {
  const demo = DEMO_MEMBERS.find((m) => m.sub === sub);
  if (demo) return { name: demo.name, centerKey: demo.center ? centerKey(demo.center) : null, centerLabel: demo.center ?? "", rankCode: demo.rankCode };
  const secret = env.CENTRAL_SERVICE_SECRET;
  const [legal, centers, rank] = await Promise.all([lookupLegalNames(secret, [sub]).catch(() => new Map<string, string>()), lookupCenterLabels(secret, [sub]).catch(() => new Map<string, string>()), lookupSharerRank(secret, sub).catch(() => null)]);
  const label = centers.get(sub) ?? "";
  return { name: (legal.get(sub) || (nickname && nickname !== NO_LEGAL_NAME ? nickname : "") || NO_LEGAL_NAME).trim().slice(0, 50), centerKey: label ? centerKey(label) : null, centerLabel: label, rankCode: rank?.rankCode ?? null };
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
  const code = (await memberFacts(env, sub)).rankCode;
  const mine = code ? rankMap.get(code)?.order : undefined;
  const need = rankMap.get(min)?.order;
  return mine !== undefined && need !== undefined && mine >= need;
}

// ---------- 儲存櫃 ----------

export const lockerRow = (db: D1Database, owner: string) => db.prepare("SELECT * FROM lockers WHERE owner_sub = ?").bind(owner).first<LockerRow>();

/** 沒有就建立（資料夾名稱＝真實姓名）；有的話，姓名或中心變了就跟著更新。 */
export async function ensureLocker(db: D1Database, owner: string, facts: MemberFacts): Promise<LockerRow> {
  const cur = await lockerRow(db, owner);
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

export type Access = { view: boolean; edit: boolean; manage: boolean; /** 看不到的原因（給鎖頭顯示）。 */ reason: string; /** 只看得到「公開給所有會員」的內容（登入會員但不是主人、協作者、白金以上）。 */ publicOnly?: boolean };
const NO = (reason: string): Access => ({ view: false, edit: false, manage: false, reason });

/**
 * 一次算好這個人對很多個儲存櫃的權限：擁有者與超級管理員＝全部；共同協作者＝可看可改；白金以上、團隊上下線、同中心會員＝一律可看；
 * 其他人照儲存櫃的瀏覽權限。linkTokens＝這次請求帶來的連結鑰匙（網址 ?k=）。
 */
export async function accessMany(ctx: Ctx, rows: LockerRow[], linkToken = ""): Promise<Map<string, Access>> {
  const out = new Map<string, Access>();
  if (!rows.length) return out;
  const s = ctx.session;
  const superAdmin = !!s?.roles.includes("super_admin");
  const rankMap = await ranks(ctx.db);
  const codes = [LOCKER_VIEW_ALL_RANK];
  const [elig, collab] = await Promise.all([
    s ? eligibilityFor(s, rankMap, codes).catch(() => new Map<string, boolean>()) : Promise.resolve(new Map<string, boolean>()),
    s ? ctx.db.prepare("SELECT owner_sub FROM locker_members WHERE member_sub = ?").bind(s.sub).all<{ owner_sub: string }>() : Promise.resolve({ results: [] as { owner_sub: string }[] }),
  ]);
  const collabOf = new Set(collab.results.map((r) => r.owner_sub));
  // 創辦人（core/founder.ts）：所有人的儲存櫃都看得到（杜杜龍 2026-12-12）。
  const viewAll = elig.get(LOCKER_VIEW_ALL_RANK) === true || !!s?.roles.includes(FOUNDER_ROLE);
  const myCenter = s?.center ? centerKey(s.center.label) : null;
  // 自己團隊的上線＋下線看得到整個儲存櫃（串接指令 2026-12-12.2）：白金以上本來就全看得到，不用問；其他人才問中央。
  const askTeam = s && s.kind === "central" && !viewAll && !superAdmin ? rows.map((r) => r.owner_sub).filter((o) => o !== s.sub && !collabOf.has(o)) : [];
  const team = askTeam.length && s && s.kind === "central" ? await teamRelated({ sub: s.sub, token: s.token }, askTeam).catch(() => new Set<string>()) : new Set<string>();
  for (const r of rows) {
    const manage = superAdmin || (!!s && s.sub === r.owner_sub);
    if (manage || collabOf.has(r.owner_sub)) {
      out.set(r.owner_sub, { view: true, edit: true, manage, reason: "" });
      continue;
    }
    // 固定規則（杜杜龍 2026-12-12，取代原本主人自己選的 5 種瀏覽權限）：白金以上＝整個儲存櫃都看得到；
    // 其他登入的會員＝只看得到主人設成「公開給所有會員」的檔案與資料夾；訪客＝看不到（清單連結另外處理）。
    // 同中心的所有會員也看得到整個儲存櫃（杜杜龍 2026-12-12）：比對儲存櫃主人的中心與看的人的中心。
    const sameCenter = !!myCenter && !!r.center_key && r.center_key === myCenter;
    if (viewAll || team.has(r.owner_sub) || sameCenter) out.set(r.owner_sub, { view: true, edit: false, manage: false, reason: "" });
    else if (s) out.set(r.owner_sub, { view: true, edit: false, manage: false, reason: "", publicOnly: true });
    else out.set(r.owner_sub, NO("登入後才能看這個儲存櫃"));
  }
  return out;
}
export async function lockerAccess(ctx: Ctx, row: LockerRow, linkToken = ""): Promise<Access> {
  return (await accessMany(ctx, [row], linkToken)).get(row.owner_sub)!;
}
/**
 * 誰看得到單一檔案（杜杜龍 2026-12-12；檔案頁與檔案留言板共用）：整個儲存櫃都看得到的人；登入會員＋這個檔案（或它所在的資料夾）已公開給所有會員；
 * 這個檔案被放進任何一份「我的最愛」（清單裡的資料一律公開給拿到連結的人，訪客也看得到）；
 * 完全公開（訪客也能看）：這個檔案或它所在的資料夾設成 2。看不到就擋下（403）。full＝能進整個儲存櫃。
 */
export async function itemViewAccess(ctx: Ctx, row: LockerRow, it: Pick<ItemRow, "id" | "owner_sub" | "folder_id" | "public">, linkToken = "", shareToken = ""): Promise<{ access: Access; full: boolean; viaShare?: boolean }> {
  const access = await lockerAccess(ctx, row, linkToken);
  const full = access.view && !access.publicOnly;
  if (full) return { access, full };
  // 單一檔案分享連結（杜杜龍 2026-12-16）：網址帶正確的分享碼 ?t=…，任何人（訪客也可以）都能看這一個檔案，但進不了整個儲存櫃。
  if (shareToken && (await checkItemShareToken(ctx.env, it.id, shareToken))) return { access, full: false, viaShare: true };
  if (await ctx.db.prepare("SELECT 1 AS x FROM my_list_items WHERE kind = 'locker' AND ref = ? LIMIT 1").bind(it.id).first()) return { access, full };
  const fold = await foldersOf(ctx.db, it.owner_sub);
  const isPublic = !!it.public || publicFolderIds(fold).has(it.folder_id);
  const everyone = it.public === 2 || publicFolderIds(fold, 2).has(it.folder_id);
  if (!everyone && !(access.view && isPublic)) fail(403, "forbidden", access.view ? "這個檔案只開放給他的團隊、同中心會員與白金以上領導人" : access.reason || "沒有權限看這個檔案");
  return { access, full };
}
/**
 * 單一檔案的分享碼（杜杜龍 2026-12-16）：檔案編號簽名後取前 12 碼，永久有效（搬資料夾、改名都不會變）。
 * 只發給可以編輯這個儲存櫃的人（主人、共同協作者、超級管理員）分享出去的網址；拿到連結的人只能看這一個檔案。
 */
export async function itemShareToken(env: Env, itemId: string): Promise<string | null> {
  const secret = urlSecret(env);
  return secret ? (await hmac(secret, `share|${itemId}`)).slice(0, 12) : null;
}
async function checkItemShareToken(env: Env, itemId: string, token: string): Promise<boolean> {
  const want = await itemShareToken(env, itemId);
  return !!want && /^[\w-]{12}$/.test(token) && want === token;
}
/** 讀儲存櫃並確認可以編輯（擁有者、共同協作者、超級管理員）；不行就擋下。 */
export async function requireLockerEdit(ctx: Ctx, owner: string): Promise<{ row: LockerRow; access: Access; s: Session }> {
  const s = ctx.session ?? fail(401, "unauthenticated", "請先登入");
  const row = (await lockerRow(ctx.db, owner)) ?? fail(404, "not_found", "找不到這個儲存櫃");
  const access = await lockerAccess(ctx, row);
  if (!access.edit) fail(403, "forbidden", "只有儲存櫃的主人與共同協作者可以這樣做");
  return { row, access, s };
}
/** 不靠登入身分：這位會員能不能把東西放進這個儲存櫃（LINE 收訊用）。 */
export async function memberCanEdit(db: D1Database, owner: string, memberSub: string): Promise<boolean> {
  if (owner === memberSub) return true;
  return !!(await db.prepare("SELECT 1 AS x FROM locker_members WHERE owner_sub = ? AND member_sub = ?").bind(owner, memberSub).first());
}

// ---------- 有期限的讀取網址 ----------

const enc = new TextEncoder();
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const hmacKeys = new Map<string, Promise<CryptoKey>>(); // 同一把金鑰只匯入一次（整櫃清單一次要簽上千個分享碼）
async function hmac(secret: string, data: string): Promise<string> {
  let kp = hmacKeys.get(secret);
  if (!kp) hmacKeys.set(secret, (kp = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])));
  const key = await kp;
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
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
  return `/api/v2/locker/raw?k=${encodeURIComponent(key)}&e=${exp}&s=${sig}${opts.name ? `&n=${encodeURIComponent(opts.name)}` : ""}${opts.download ? "&dl=1" : ""}`;
}
export async function verifyRawUrl(env: Env, url: URL): Promise<string | null> {
  const secret = urlSecret(env);
  const key = url.searchParams.get("k") ?? "";
  const exp = Number(url.searchParams.get("e"));
  const sig = url.searchParams.get("s") ?? "";
  if (!secret || !/^locker\/[\w-]+\/[\w.-]+$/.test(key) || !Number.isInteger(exp) || exp < Date.now() / 1000) return null;
  const expected = await hmac(secret, `${key}|${exp}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? key : null;
}

export async function toItem(env: Env, r: ItemRow): Promise<LockerItem> {
  const link = r.kind === "link";
  const [url, thumbUrl, downloadUrl] = link ? [r.url ?? "", null, null] : await Promise.all([rawUrl(env, r.r2_key), rawUrl(env, r.thumb_key), rawUrl(env, r.r2_key, { name: r.name, download: true })]);
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    folderId: r.folder_id,
    ownerSub: r.owner_sub,
    url: url ?? "",
    thumbUrl: thumbUrl ?? (r.kind === "image" ? url : null),
    downloadUrl,
    mime: r.mime,
    bytes: r.bytes,
    width: r.width,
    height: r.height,
    durationSec: r.duration_sec,
    source: r.source === "upload" ? "upload" : "line",
    by: r.created_name,
    createdAt: r.created_at,
    ...(r.public ? { public: true } : {}),
    ...(r.public === 2 ? { everyone: true } : {}),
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

export async function lockerInfo(ctx: Ctx, row: LockerRow, access: Access): Promise<LockerInfo> {
  const [usage, cfg, rankMap, members] = await Promise.all([
    lockerUsage(ctx.db, row.owner_sub),
    loadConfig(ctx.db),
    ranks(ctx.db),
    access.manage ? ctx.db.prepare("SELECT member_sub AS sub, member_name AS name, member_avatar AS avatar FROM locker_members WHERE owner_sub = ? ORDER BY added_at").bind(row.owner_sub).all<{ sub: string; name: string; avatar: string }>() : Promise.resolve(null),
  ]);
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
      // 容量明細（杜杜龍 2026-12-16：設定面板顯示「獎銜容量＋年資等級獎勵」）
      ...(q.source === "tier" ? { quotaParts: { baseGb: q.baseGb ?? 0, level: q.level ?? 0, bonusGb: q.bonusGb ?? 0 } } : {}),
    }))),
    ...(access.publicOnly ? { publicOnly: true } : {}),
    counts: usage.counts,
    can: { edit: access.edit, manage: access.manage },
    ...(members ? { members: members.results, linkToken: row.link_token } : {}),
  };
}

export async function foldersOf(db: D1Database, owner: string): Promise<FolderRow[]> {
  return (await db.prepare("SELECT id, owner_sub, parent_id, name, slug, public FROM locker_folders WHERE owner_sub = ? ORDER BY name").bind(owner).all<FolderRow>()).results;
}
/** 每個資料夾（含底下各層）有幾個檔案。 */
export async function folderCounts(db: D1Database, owner: string, folders: FolderRow[]): Promise<Map<string, number>> {
  const { results } = await db.prepare("SELECT folder_id AS f, COUNT(*) AS n FROM locker_items WHERE owner_sub = ? GROUP BY folder_id").bind(owner).all<{ f: string; n: number }>();
  const own = new Map(results.map((r) => [r.f, r.n]));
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
export const toFolder = (f: FolderRow, counts: Map<string, number>): LockerFolder => ({ id: f.id, parentId: f.parent_id, name: f.name, count: counts.get(f.id) ?? 0, slug: f.slug || f.name, ...(f.public ? { public: true } : {}), ...(f.public === 2 ? { everyone: true } : {}) });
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
  const { results } = await env.DB.prepare("SELECT id, r2_key FROM locker_items WHERE kind = 'image' AND thumb_key IS NULL AND r2_key IS NOT NULL ORDER BY created_at DESC LIMIT ?").bind(limit).all<{ id: string; r2_key: string }>();
  let done = 0;
  for (const r of results) {
    let thumbKey = r.r2_key;
    try {
      const obj = await bucket.get(r.r2_key);
      const thumb = obj && obj.size <= 12 * 1024 * 1024 ? await lockerThumbOf(env, await new Response(obj.body).arrayBuffer()) : null;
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

export type NewFile = { owner: string; folderId?: string; by: { sub: string; name: string }; source: "line" | "upload"; name: string; mime: string; /** 整個檔案（照片一定要給這個才能壓縮）或資料串流（影片、大檔）二選一。 */ data?: ArrayBuffer; stream?: ReadableStream<Uint8Array>; /** 已知大小（串流時用來先檢查空間）。 */ size?: number; thumb?: ArrayBuffer | null; width?: number; height?: number; durationSec?: number; srcRef?: string; /** 影片已經照規格壓過了（網頁上傳時在瀏覽器壓好）。 */ compressed?: boolean };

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
export const duplicateText = (kind: LockerKind, name: string) => `這個${kind === "image" ? "照片" : kind === "video" ? "影片" : "檔案"}已經存過了（「${name}」），這次不重複存。`;
/**
 * 還沒下載內容就能判斷的重複（杜杜龍 2026-12-12：大檔也要先告知重複、不處理）：影片、其他檔案＝同類型、同大小；其他檔案還要同檔名。照片要比內容，這裡不判斷。
 */
export async function sameSizeItem(db: D1Database, owner: string, kind: LockerKind, bytes: number, name: string): Promise<{ name: string } | null> {
  if (!(bytes > 0) || kind === "image" || kind === "link") return null;
  return db.prepare(`SELECT name FROM locker_items WHERE owner_sub = ? AND kind = ? AND bytes_before = ? ${kind === "file" ? "AND name = ?" : ""} LIMIT 1`).bind(owner, kind, bytes, ...(kind === "file" ? [name] : [])).first<{ name: string }>();
}
export async function addLockerFile(env: Env, db: D1Database, f: NewFile): Promise<string | null> {
  const bucket = env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
  if (f.srcRef && (await db.prepare("SELECT 1 AS x FROM locker_items WHERE src_ref = ?").bind(f.srcRef).first())) return null;
  const app = (await loadConfig(db)).app;
  const maxBytes = app.lockerFileMaxMb * MB;
  const q = await quotaFor(env, db, f.owner);
  if (q.source === "none") throw new LockerError("quota", "你的獎銜目前沒有對應的儲存櫃容量，暫時不能存檔");
  const quotaGb = q.gb;
  const quota = Math.round(quotaGb * 1024 * MB);
  const known = f.data?.byteLength ?? f.size ?? 0;
  if (known > maxBytes) throw new LockerError("too_large", `檔案超過單檔上限 ${app.lockerFileMaxMb}MB`);
  const used = (await lockerUsage(db, f.owner)).bytes;
  if (quota > 0 && used + known > quota) throw new LockerError("quota", `儲存櫃空間已滿（上限 ${quotaGb}GB）`);
  // 重複檔案（杜杜龍 2026-12-11）：照片＝原檔內容指紋一樣；影片、其他檔案＝同類型、同大小（LINE 傳來的影片檔名每次不同，用大小判斷），
  // 其他檔案還要同檔名。同一個儲存櫃已經有就不存，丟出 duplicate 讓呼叫端告知。
  const name0 = cleanName(f.name) || "未命名";
  const kind0 = lockerKindOf(f.mime, name0);
  let hash: string | null = null;
  if (f.data) hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", f.data))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const dup = hash
    ? await db.prepare("SELECT name FROM locker_items WHERE owner_sub = ? AND content_hash = ? LIMIT 1").bind(f.owner, hash).first<{ name: string }>()
    : await sameSizeItem(db, f.owner, kind0, known, name0);
  if (dup) throw new LockerError("duplicate", duplicateText(kind0, dup.name));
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
    if (e instanceof ImportError) throw new LockerError(e.code === "file_too_large" ? "too_large" : e.code, e.code === "file_too_large" ? `檔案超過上限（單檔 ${app.lockerFileMaxMb}MB，或儲存櫃空間已滿）` : e.message);
    throw e;
  }
  let thumbKey: string | null = null;
  if (thumb && thumb.byteLength && kind !== "file") {
    thumbKey = `${dir}/${id}.t.jpg`;
    await bucket.put(thumbKey, thumb, { httpMetadata: { contentType: "image/jpeg" } }).catch(() => (thumbKey = null));
    if (thumbKey) bytes += thumb.byteLength;
  }
  const res = await db
    .prepare("INSERT OR IGNORE INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, thumb_key, mime, bytes, bytes_before, width, height, duration_sec, compress, source, src_ref, created_by, created_name, content_hash, body, taken_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, f.owner, f.folderId ?? "", kind, outName, key, thumbKey, mime, bytes, before, width, height, Math.max(0, Math.round(f.durationSec ?? 0)), kind === "video" && !f.compressed ? "pending" : "", f.source, f.srcRef ?? null, f.by.sub, f.by.name.slice(0, 50), hash, kind === "file" ? lockerBodyOf(mime, outName, f.data) : "", takenAt)
    .run();
  if (!res.meta?.changes) {
    // 同一則訊息剛好同時處理兩次：後到的把檔案清掉。
    await Promise.all([bucket.delete(key).catch(() => undefined), thumbKey ? bucket.delete(thumbKey).catch(() => undefined) : null]);
    return null;
  }
  return id;
}

/** 讀網頁標題用的對外連線（測試時可以換掉）。 */
let linkFetcher: typeof fetch = (...a) => fetch(...a);
export const setLockerFetch = (f: typeof fetch | null) => void (linkFetcher = f ?? ((...a) => fetch(...a)));

/** 存一個網址連結。名稱沒給就試著讀網頁標題，讀不到用網域。 */
export async function addLockerLink(db: D1Database, o: { owner: string; folderId?: string; by: { sub: string; name: string }; source: "line" | "upload"; url: string; name?: string; srcRef?: string }): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(o.url);
  } catch {
    throw new LockerError("bad_url", "網址格式不正確");
  }
  if (!/^https?:$/.test(u.protocol)) throw new LockerError("bad_url", "只能存 http 或 https 開頭的網址");
  if (o.srcRef && (await db.prepare("SELECT 1 AS x FROM locker_items WHERE src_ref = ?").bind(o.srcRef).first())) return null;
  const same = await db.prepare("SELECT name FROM locker_items WHERE owner_sub = ? AND kind = 'link' AND url = ? LIMIT 1").bind(o.owner, u.href.slice(0, 2000)).first<{ name: string }>();
  if (same) throw new LockerError("duplicate", `這個連結已經存過了（「${same.name}」），這次不重複存。`);
  let name = cleanName(o.name ?? "");
  if (!name && isPublicHost(u)) name = cleanName((await fetchLinkTitle(u, linkFetcher).catch(() => null)) ?? "");
  if (!name) name = u.hostname.replace(/^www\./, "");
  const id = lockerId();
  const res = await db
    .prepare("INSERT OR IGNORE INTO locker_items (id, owner_sub, folder_id, kind, name, url, source, src_ref, created_by, created_name) VALUES (?, ?, ?, 'link', ?, ?, ?, ?, ?, ?)")
    .bind(id, o.owner, o.folderId ?? "", name, u.href.slice(0, 2000), o.source, o.srcRef ?? null, o.by.sub, o.by.name.slice(0, 50))
    .run();
  return res.meta?.changes ? id : null;
}

/** 刪除檔案（連同雲端儲存裡的主檔與縮圖）。 */
export async function deleteItems(env: Env, db: D1Database, rows: { id: string; r2_key: string | null; thumb_key: string | null }[]): Promise<void> {
  for (const r of rows) {
    await db.prepare("DELETE FROM locker_items WHERE id = ?").bind(r.id).run();
    if (env.MEDIA) for (const k of [r.r2_key, r.thumb_key]) if (k) await env.MEDIA.delete(k).catch(() => undefined);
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
  const PUB = "(i.public >= 1 OR i.folder_id IN (SELECT id FROM locker_folders WHERE public >= 1))";
  const statSql = (cond: string) => `SELECT owner_sub AS o, COUNT(*) AS n, (SELECT GROUP_CONCAT(k, '|') FROM (SELECT COALESCE(x.thumb_key, x.r2_key) AS k FROM locker_items x WHERE x.owner_sub = i.owner_sub AND x.kind = 'image' ${cond.replace(/i\./g, "x.")} ORDER BY x.created_at DESC LIMIT 4)) AS thumbs FROM locker_items i WHERE 1 = 1 ${cond} GROUP BY owner_sub`;
  type St = { o: string; n: number; thumbs: string | null };
  const [access, stats, pubStats] = await Promise.all([accessMany(ctx, rows), ctx.db.prepare(statSql("")).all<St>(), ctx.db.prepare(statSql(`AND ${PUB}`)).all<St>()]);
  const stat = new Map(stats.results.map((r) => [r.o, r]));
  const pub = new Map(pubStats.results.map((r) => [r.o, r]));
  const out: AlbumFolder[] = [];
  for (const r of rows) {
    const a = access.get(r.owner_sub)!;
    // 只看得到公開內容的人：數量與縮圖只算公開的；一個公開的都沒有＝顯示鎖頭與原因。訪客＝鎖頭。
    const st = a.publicOnly ? pub.get(r.owner_sub) : stat.get(r.owner_sub);
    const open = a.view && (!a.publicOnly || !!st?.n);
    const thumbs = open && st?.thumbs ? (await Promise.all(st.thumbs.split("|").map((k) => rawUrl(ctx.env, k)))).filter((x): x is string => !!x) : [];
    out.push({ id: `locker:${r.owner_sub}`, kind: "locker", key: r.owner_sub, title: r.owner_name, urlName: r.slug || r.owner_name, subtitle: r.center_label || undefined, groupId: "album", parent: `album:${root}`, count: open ? (st?.n ?? 0) : 0, thumb: thumbs[0] ?? null, thumbs, locked: !open, ...(open ? {} : { lockReason: a.view ? "只開放給他的團隊與白金以上領導人" : a.reason }), canEdit: a.edit });
  }
  return out;
}

import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
/** 行動大學 API 共用核心：基礎：型別、共用小工具、登入身分、資料讀取輔助（杜杜龍 2026-11-27 從 api-core.ts 依功能拆出；api-core.ts 會全部轉出，舊的 import 不用改）。 */
import { FOUNDER_ROLE, isFounder } from "./founder.ts";
import { DEMO_MEMBERS, ACHIEVEMENT_TYPES, ACH_UNITS, iconText, type AchievementType, type AdminAchievement, type ClientPlatform, type ContentGate, type Member, type NoticeType, NOTICE_TYPES, type BrandCover, FEATURES, type Rank } from "../contract.ts";
import { amwayMe, centerKey, forgetMember, profileKnown, isAdmin, looksLikeJwt, memberContext, rankEligibility, verifyAccessToken } from "../central.ts";
import type { D1Database, D1PreparedStatement, Env } from "../d1.ts";
import { evaluateAchievements } from "../achievements.ts";
import { loadConfig } from "../ui-config.ts";
import { pubUrl } from "./course-admin.ts";
import { text } from "./course-fields.ts";
import { notMediaFileSql } from "./file-media.ts";
import { UPGRADING_MSG } from "../../../../packages/server-shared/src/upgrading.ts";
import type { Need } from "./request-need.ts";

export const SESSION_DAYS = 30;

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const fail = (status: number, code: string, message: string): never => {
  throw new HttpError(status, code, message);
};

/** demo：模擬會員（rankCode 為示範獎銜）；central：中央會員（不持有獎銜，資格每次向中央查詢）。 */
export type SessionBase = { /** 會員中心這一刻沒有回答（職務或獎銜問不到）：不可以拿來更新資料庫裡的身分，權限不足時要請他稍後再試（不可以說他沒有權限）。 */ unsure?: boolean; /** 沒有回答，而且連 5 分鐘內的舊結果都沒有（/me 不可以拿它回「一般會員」）。 */ blank?: boolean; /** 這次的回應可能比他應有的少（職務、獎銜或上下線有一項問不到）：api.ts 會加上 x-identity-unsure，App 會自動再問一次。 */ partial?: boolean; /** 「檢視身份」模式（core/view-as.ts）：超級管理員用這位會員的身份看畫面；by＝真正登入的超級管理員；token＝超級管理員本人的中央登入（只放記憶體，代看團隊用，串接指令 2026-12-12.3）。只能讀、不能寫。 */ viewAs?: { by: string; token?: string }; sub: string; name: string; role: "student" | "admin"; roles: string[]; hglobal: boolean; center: { key: string; label: string } | null };
export type Session = SessionBase & ({ kind: "demo"; rankCode: string } | { kind: "central"; token: string; avatarUrl: string | null; rankValue?: string | null; rankLabel?: string });
export type Ctx = { env: Env; db: D1Database; req: Request; url: URL; platform: ClientPlatform; session: Session | null; /** 回應送出後才做的背景工作（沒有執行環境時為 undefined，呼叫端就改成等它做完）。 */ defer?: (p: Promise<unknown>) => void; touched?: string; /** 功能權限模組放行（core/perm.ts 的 permGate）：這個請求屬於「已開放給這個人」的設定頁，超級管理員／管理員專用的檢查看到它就放行（只限這個請求）。 */ permGrant?: { route: string; level: "view" | "edit" }; /** 品牌 logo（組課程封面用，列表／詳情載入）。 */ brands?: BrandRow[]; /** 清單的區塊（顯示在上拉選單的）：courseId → 區塊。 */ blocks?: Map<string, SheetBlock[]>; /** 中心縮寫（centerKey → slug），列表／詳情組課程網址用。 */ centerSlugs?: Map<string, string>; seriesSlugs?: Map<string, string>; /** 只有一門課的系列（邀請／分享直接用系列短網址）。 */ singleSeries?: Set<string>; /** 非寰宇可用內容設定（core/content-gate.ts 的 loadGate 放的）。 */ gate?: ContentGate };

export type BrandRow = { id: string; name: string; logo_key: string | null; bg_key: string | null; bg_color: string | null; bg_color_dark: string | null; categories: string; art_version: number };
export const loadBrands = async (db: D1Database): Promise<BrandRow[]> => (await db.prepare("SELECT id, name, logo_key, bg_key, bg_color, bg_color_dark, categories, art_version FROM brand_logos WHERE logo_key IS NOT NULL ORDER BY sort_order, created_at").all<BrandRow>()).results;
/** 課程的品牌封面（杜杜龍 2026-11-18）：選了品牌、而且沒有手動上傳封面／EDM 才用品牌 logo（手動上傳 > 品牌 logo > 文字封面）。 */
/** 品牌（可複選，杜杜龍 2026-12-07）：brand_ids 是逗號分隔的品牌編號（依勾選順序）。 */
export const splitBrandIds = (v: string | null | undefined): string[] => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export function brandFor(ctx: Ctx, row: { brand_id?: string | null; edm_key?: string | null; cover_key?: string | null }): BrandCover | null {
  if (!row.brand_id || row.edm_key || row.cover_key) return null;
  const b = ctx.brands?.find((x) => x.id === row.brand_id);
  return b?.logo_key ? { logoUrl: brandUrl(b.logo_key, b.art_version), bgColor: b.bg_color, bgColorDark: b.bg_color_dark, bgUrl: b.bg_key ? brandUrl(b.bg_key, b.art_version) : null } : null;
}
/** 清單的區塊（只列勾了「顯示在上拉選單」的）：上拉選單用；count＝底下有內容的素材數（不含附件，杜杜龍 2026-12-12）。 */
/** 區塊名稱的換行只用在封面文字（杜杜龍 2026-12-04）；其他所有地方一律把換行換成空白、單行顯示。 */
/** 區塊的分類＝自己的＋教材卡的（上層鎖住、下層可再加，杜杜龍 2026-12-08）；品牌同理。封面 logo 仍只看區塊自己的品牌。 */
const withParent = (own: string, parent: string) => [...new Set(`${own}、${parent}`.split(/[、,，]+/).map((x) => x.trim()).filter(Boolean))].join("、");
export const flatTitle = (t: string) => t.replace(/\n/g, ""); // 只換行沒打空格＝不補空格（杜杜龍 2026-12-04）
export type SheetBlock = { id: string; title: string; coverUrl: string | null; brand: BrandCover | null; count: number; categories: string; brandId: string | null; /** 全部品牌（可複選，依勾選順序；brandId＝第一個）。 */ brandIds: string[]; /** 連結區塊：內容在另一份清單（不算在這份清單自己的教材數裡）。 */ linked?: boolean };
/** brandsP：呼叫端已經開始查的品牌（同一個請求裡不必再查一次）；不給就自己查。三個互不相依的查詢（區塊、品牌、區塊照片數）一起送出，只來回一趟。 */
export async function loadBlocks(db: D1Database, brandsP?: Promise<BrandRow[]>): Promise<Map<string, SheetBlock[]>> {
  const [{ results }, brands, photoRows] = await Promise.all([
    db
      .prepare("SELECT l.id, l.course_id, l.kind, l.title, l.cover_key, l.art_version, l.brand_id, l.brand_ids, l.categories, c.brand_ids AS course_brands, c.category AS course_cats, l.in_sheet, l.link_block_id, (l.media_type <> 'demo' AND l.media_ref IS NOT NULL) OR EXISTS (SELECT 1 FROM lesson_attachments a WHERE a.lesson_id = l.id) AS has, (l.kind = 'material' AND EXISTS (SELECT 1 FROM lesson_attachments a WHERE a.lesson_id = l.id AND a.kind IN ('link', 'file') AND COALESCE(a.att_type, '') <> 'amway_learn' AND (l.open_new = 1 OR " + notMediaFileSql("a") + ")) AND (CASE WHEN l.open_new IS NULL THEN COALESCE((SELECT a.att_type FROM lesson_attachments a WHERE a.lesson_id = l.id AND a.kind IN ('link', 'file') ORDER BY a.created_at LIMIT 1), '') NOT IN ('youtube', 'vimeo', 'ganjing') ELSE l.open_new = 1 END)) AS dl FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.course_id IN (SELECT course_id FROM lessons WHERE kind = 'section') AND l.is_full = 0 ORDER BY l.course_id, l.position")
      .all<{ id: string; course_id: string; kind: string; title: string; cover_key: string | null; art_version: number; brand_id: string | null; brand_ids: string; categories: string; course_brands: string; course_cats: string; in_sheet: number; link_block_id: string | null; has: number; dl: number }>(),
    brandsP ?? loadBrands(db),
    db.prepare("SELECT owner_key, COUNT(*) AS n FROM cover_media WHERE owner_kind = 'course' AND scope = 'cover' GROUP BY owner_key").all<{ owner_key: string; n: number }>(),
  ]);
  const counts = new Map<string, number>(); // 每個區塊底下有內容的素材數（連結區塊要用來源區塊的數字）
  const links: { block: SheetBlock; src: string }[] = [];
  const filesOnly = new Set<SheetBlock>(); // 底下有附件的區塊：最後若沒有任何教材內容（只有附件），整個不列進上拉選單，管理員也一樣
  let any: string | null = null;
  const map = new Map<string, SheetBlock[]>();
  let cur: SheetBlock | null = null;
  let curCourse = "";
  let curShown = false;
  for (const r of results) {
    // 附件（勾了「開新視窗下載」的檔案／連結教材，與課程頁「附件」分頁同一個判斷）不算區塊的教材數：上拉選單只算教材內容（杜杜龍 2026-12-12）。
    if (r.dl) {
      if (cur && r.course_id === curCourse) filesOnly.add(cur);
      r.has = 0;
    }
    if (r.course_id !== curCourse) {
      curCourse = r.course_id;
      cur = null;
    }
    if (r.kind === "section") {
      any = r.id;
      curShown = r.in_sheet === 1 && !!r.title.trim(); // 沒有名稱的區塊不列進上拉選單（杜杜龍 2026-12-11）
      cur = null;
      if (curShown) {
        const b = r.brand_id ? brands.find((x) => x.id === r.brand_id) : undefined;
        const brand: BrandCover | null = !r.cover_key && b?.logo_key ? { logoUrl: brandUrl(b.logo_key, b.art_version), bgColor: b.bg_color, bgColorDark: b.bg_color_dark, bgUrl: b.bg_key ? brandUrl(b.bg_key, b.art_version) : null } : null;
        cur = { id: r.id, title: flatTitle(r.title), coverUrl: r.cover_key ? pubUrl(r.cover_key, r.art_version) : null, brand, count: 0, categories: withParent(r.categories, r.course_cats), brandId: r.brand_id, brandIds: [...new Set([...splitBrandIds(r.brand_ids), ...splitBrandIds(r.course_brands)])], ...(r.link_block_id ? { linked: true } : {}) };
        if (r.link_block_id) links.push({ block: cur, src: r.link_block_id });
        const list = map.get(r.course_id) ?? [];
        list.push(cur);
        map.set(r.course_id, list);
      }
    } else if (r.has && any) counts.set(any, (counts.get(any) ?? 0) + 1);
    if (r.kind !== "section" && cur && r.has) cur.count++;
  }
  // 區塊照片也算內容（杜杜龍 2026-11-24：沒內容的區塊不對外展示，有照片就不是空的）。
  const photoCounts = new Map<string, number>(photoRows.results.map((r) => [r.owner_key, r.n]));
  for (const list of map.values()) for (const b of list) if (!links.some((l) => l.block === b)) b.count += photoCounts.get(b.id) ?? 0;
  // 只有附件、沒有教材內容的區塊：上拉選單整個不列（杜杜龍 2026-12-12「上拉選單不顯示附件，只要顯示教材內容」）。
  for (const [k, list] of map) {
    const keep = list.filter((b) => !(filesOnly.has(b) && b.count === 0));
    if (keep.length !== list.length) keep.length ? map.set(k, keep) : map.delete(k);
  }
  if (links.length) {
    // 連結區塊（品牌資訊卡）：數量用來源區塊的；封面＝來源清單的系列封面。
    const arts = (await db.prepare("SELECT c.id, COALESCE(a.cover_key, a.edm_key, c.cover_key) AS cover_key, NULL AS edm_key, COALESCE(a.art_version, c.art_version) AS art_version FROM courses c LEFT JOIN series_art a ON a.series = c.series AND c.series <> ''").all<{ id: string; cover_key: string | null; edm_key: string | null; art_version: number }>()).results;
    const srcCourse = new Map(results.filter((r) => r.kind === "section").map((r) => [r.id, r.course_id]));
    for (const { block, src } of links) {
      block.count = (counts.get(src) ?? 0) + (photoCounts.get(src) ?? 0);
      const a = arts.find((x) => x.id === srcCourse.get(src));
      const key = a?.cover_key || a?.edm_key;
      if (a && key) block.coverUrl = pubUrl(key, a.art_version);
    }
  }
  return map;
}
/** 區塊的品牌封面：選了品牌、而且區塊沒有自己上傳的封面才用品牌 logo。 */
export function brandForBlock(ctx: Ctx, brandId: string | null, coverKey: string | null): BrandCover | null {
  return brandFor(ctx, { brand_id: brandId, cover_key: coverKey });
}
export const brandUrl = (key: string, v: number) => `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=${v}`;


// ---------- helpers ----------

export function platformOf(req: Request): ClientPlatform {
  const p = req.headers.get("x-client-platform");
  return p === "ios" || p === "android" ? p : "web";
}

export function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function sha256(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
export function randomToken(bytes = 32): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** 付款代碼：P＋8 碼（去掉易混淆字元），唯一；匯款備註填寫，對帳以代碼為準。 */
export function payRef(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return `P${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => alphabet[b % alphabet.length]).join("")}`;
}
export function orderId(now: Date): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => alphabet[b % alphabet.length]).join("");
  return `ORD-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${rand}`;
}
export const iso = (d = new Date()) => d.toISOString();

export const clientErrorHits = new Map<string, { at: number; n: number }>();
export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return fail(400, "bad_json", "請求格式錯誤");
  }
}

export function requireMember(ctx: Ctx): Session {
  return ctx.session ?? fail(401, "unauthenticated", "請先登入");
}
/** 最高管理員（超級管理員）；總部秘書沒有這個權限。 */
export function requireSuperAdmin(ctx: Ctx): Session {
  const s = requireMember(ctx);
  // ctx.permGrant：超級管理員把這一頁開放給這個人（功能權限模組，core/perm.ts）；只會出現在登記於那一頁底下的網址。
  if (!s.roles.includes("super_admin") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員可以使用");
  return s;
}
export function requireAdmin(ctx: Ctx): Session {
  const s = requireMember(ctx);
  if (s.role !== "admin" && !ctx.permGrant) fail(403, "forbidden", "需要管理員權限");
  return s;
}

export const demoEnabled = (env: Env) => env.DEMO_LOGIN === "on";

/** 會員最新本名與頭像（migration 0135 member_profiles；2026-12-12 起 name 只存本名，暱稱不用）：登入使用時只有「變動」才寫入，相簿上傳者標記永遠顯示最新版本（杜杜龍 2026-11-25）。 */
export const profMemo = new Map<string, string>();
export async function touchProfile(db: D1Database, sub: string, name: string, avatar: string | null): Promise<void> {
  if (!name || name === "會員" || name === NO_LEGAL_NAME) return;
  const sig = `${name}|${avatar ?? ""}`;
  if (profMemo.get(sub) === sig) return;
  profMemo.set(sub, sig);
  await db
    .prepare("INSERT INTO member_profiles (sub, name, avatar, updated_at, name_checked_at) VALUES (?1, ?2, ?3, datetime('now'), datetime('now')) ON CONFLICT(sub) DO UPDATE SET name = ?2, avatar = ?3, updated_at = datetime('now'), name_checked_at = datetime('now') WHERE name <> ?2 OR avatar <> ?3")
    .bind(sub, name.slice(0, 60), (avatar ?? "").slice(0, 500))
    .run()
    .catch(() => void profMemo.delete(sub));
}

/** 會員中心暫時沒有回答（5xx、429、逾時），而這件事一定要現在確認身分才能做：請他稍後再試（App 會照秒數自動再送一次）。不可以說「沒有權限」。 */
export const busy = (): never => fail(503, "identity_busy", UPGRADING_MSG);

/**
 * need：這個請求拿身分來做什麼（central.ts 的 memberContext）："show" 決定畫面、"content" 給看限定內容、"manage" 看管理資料、"act" 寫入或管理動作；見 core/request-need.ts。
 * fresh：打開 App 時要拿最新的會員資料（10 秒內剛問過的不重問）。
 */
export type SessionNeed = { need?: Need; fresh?: boolean; warmAmway?: boolean; light?: boolean };
export async function loadSession(env: Env, req: Request, opts: SessionNeed = {}): Promise<Session | null> {
  const db = env.DB;
  const need = opts.need ?? "show";
  const auth = req.headers.get("authorization") ?? "";
  const jwt = /^Bearer (\S+)$/.exec(auth)?.[1];
  if (jwt && looksLikeJwt(jwt)) {
    const sub = await verifyAccessToken(jwt);
    if (!sub) return null;
    // 「完善資料」視窗的請求只需要知道是誰（帶著會員本人的 Token 轉給會員中心），不必先問名稱與職務，省下一趟。
    if (opts.light) return { kind: "central", sub, name: "", avatarUrl: null, role: "student", token: jwt, roles: [], hglobal: false, center: null };
    if (opts.fresh) forgetMember(sub, 10_000);
    // 向會員中心的查詢同時送出（/me 還會順便預先查好 Amway 資料，後面直接用快取）。
    // 名稱頭像、Amway 預查只是顯示用：查詢本身出錯也不能讓整個請求失敗（2026-11-21）；權限（職務）不在這裡吞掉錯誤，避免管理員被誤判降級。
    const [known, superAdmin, ask, founder] = await Promise.all([profileKnown(sub, jwt).catch(() => undefined), isAdmin(sub, jwt, env.LEARN_ADMIN_SUBS), memberContext(sub, jwt, need), isFounder(db, sub), opts.warmAmway ? amwayMe(sub, jwt).catch(() => undefined) : undefined]);
    // 會員中心明確說這張短期憑證無效（401）：App 收到會先換一張新的再送一次（換得到就照常，不會登出）；不可以悄悄當成訪客，會員會看到訪客的畫面。
    if (ask.refused) fail(401, "unauthenticated", "請先登入");
    // 會員中心沒有回答：畫面沿用 5 分鐘內最近一次的職務（只放記憶體）；要看限定內容或要動手做事的，一律當作「還不知道」，
    // 沒有過關的回應會改成「請稍後再試」（api.ts），不可以當成沒有職務，也不可以拿記得的職務放行（串接指令 2026-12-23.1）。
    const mc = ask.unsure && need !== "show" ? { ...ask, roles: [], hglobal: false, center: null } : ask;
    // 管理員（可管理課程、審核全部報名）＝超級管理員、總部秘書，或 LEARN_ADMIN_SUBS 指定的會員。
    const admin = superAdmin || mc.roles.includes("super_admin") || mc.roles.includes("secretary");
    // 名字這次問不到：用本站上次記下的（只用來顯示與簽名，不寫回）。
    const prof = known ?? (await db.prepare("SELECT name, avatar FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string; avatar: string | null }>().then((r) => ({ name: r?.name || "會員", avatarUrl: r?.avatar || null })).catch(() => ({ name: "會員", avatarUrl: null })));
    if (known) await touchProfile(db, sub, prof.name, prof.avatarUrl);
    return { kind: "central", sub, name: prof.name, avatarUrl: prof.avatarUrl, role: admin ? "admin" : "student", token: jwt, roles: founder ? [FOUNDER_ROLE, ...mc.roles] : mc.roles, hglobal: mc.hglobal, center: mc.center, ...(ask.unsure ? { unsure: true } : {}), ...(ask.blank ? { blank: true, partial: true } : {}) };
  }
  if (!demoEnabled(env)) return null;
  const m = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(auth);
  if (!m) return null;
  const row = await db
    .prepare("SELECT member_sub, display_name, rank_code, role FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256(m[1]), iso())
    .first<{ member_sub: string; display_name: string; rank_code: string; role: "student" | "admin" }>();
  if (!row) return null;
  const d = DEMO_MEMBERS.find((x) => x.sub === row.member_sub);
  return {
    kind: "demo",
    sub: row.member_sub,
    name: row.display_name,
    rankCode: row.rank_code,
    role: row.role,
    roles: d?.roles ?? [],
    hglobal: d?.hglobal ?? false,
    center: d?.center ? { key: centerKey(d.center), label: d.center } : null,
  };
}

/**
 * 本站的獎銜表（ranks）跟著中央同步（串接指令 2026-12-09.6、檢查清單 58：全球獎銜，33 階 → 43 階）：
 * 獎銜清單、順序、名稱一律以中央 field-definitions 的 rank 選項為準，本站只是副本（課程「最低獎銜」、手動獎銜名稱、排序用）。
 * 會員開 App（GET /me）讀到中央的選項後，和本站不同就整份更新：順序依中央（10、20、30…），名稱用 label；
 * 中央沒有的舊代碼保留（排在最後，課程與報名紀錄還會引用），不刪除。讀不到中央選項就不動。
 */
export async function syncRanks(db: D1Database, opts: Map<string, string>, local: Map<string, Rank>): Promise<boolean> {
  const list = [...opts].filter(([code, label]) => code && label);
  if (!list.length) return false;
  const same = list.every(([code, label], i) => {
    const r = local.get(code);
    return r && r.name === label && [...local.values()].filter((x) => x.order < r.order).length === i;
  });
  if (same) return false;
  // 名稱與順序都有唯一限制：先把所有列暫時改成不會撞的值，再寫入中央的順序與名稱，最後把中央沒有的舊代碼排到最後。
  await db.batch([
    db.prepare("UPDATE ranks SET sort_order = -100000 - sort_order, name = code || char(1) || name"),
    ...list.map(([code, label], i) =>
      db.prepare("INSERT INTO ranks (code, name, sort_order) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order").bind(code, label.slice(0, 40), (i + 1) * 10),
    ),
    // 舊代碼的名稱若已被中央的新代碼用掉（例如代碼改名），在名稱後面加上（舊代碼）避免撞名稱唯一限制而整批失敗。
    db.prepare("UPDATE ranks SET sort_order = 1000000 - sort_order, name = substr(name, instr(name, char(1)) + 1) || CASE WHEN EXISTS (SELECT 1 FROM ranks r WHERE r.sort_order > 0 AND r.name = substr(ranks.name, instr(ranks.name, char(1)) + 1)) THEN '（' || code || '）' ELSE '' END WHERE sort_order < 0"),
  ]);
  return true;
}

export async function ranks(db: D1Database): Promise<Map<string, Rank>> {
  const { results } = await db.prepare("SELECT code, name, sort_order FROM ranks ORDER BY sort_order").all<{
    code: string;
    name: string;
    sort_order: number;
  }>();
  return new Map(results.map((r) => [r.code, { code: r.code, name: r.name, order: r.sort_order }]));
}

export const ROLE_TITLES: Record<string, string> = { founder: "寰宇創辦人", super_admin: "超級管理員", secretary: "總部秘書", president: "會長", sound: "音控", course: "課務", reviewer: "審核員" };
/** 對外顯示的獎銜：會員中心獎銜為「無」（或沒填）時顯示「安麗寶寶」；其餘用獎銜階梯的名稱。 */
export function rankLabelOf(v: string | null, rankMap: Map<string, Rank>): string {
  if (!v || v === "none" || v === "無") return "安麗寶寶";
  return rankMap.get(v)?.name ?? v;
}
export function memberOf(s: Session, rankMap: Map<string, Rank>, extra: { duties?: string[] } = {}): Member {
  const titles = [...s.roles.map((r) => ROLE_TITLES[r]).filter(Boolean), ...(extra.duties ?? [])];
  // 審核入口（reviewer）：職務含超管／秘書／審核員／會長任一個（串接指令 2026-12-09.7 第 59 項），或本站審核群組成員。
  const base = { sub: s.sub, name: s.name, role: s.role, titles: [...new Set(titles)], reviewer: s.role === "admin" || ["super_admin", "secretary", "reviewer", "president"].some((r) => s.roles.includes(r)) || !!extra.duties?.length, center: s.center?.label ?? null, ...(!s.hglobal && s.role !== "admin" ? { nonHglobal: true } : {}) };
  // 中央會員的獎銜屬 Amway 資料，App 不取得也不顯示；只有模擬會員帶示範獎銜。
  if (s.kind === "central") return { ...base, rank: null, demo: false, avatarUrl: s.avatarUrl, rankLabel: s.rankLabel ?? (s.rankValue === undefined ? null : rankLabelOf(s.rankValue, rankMap)), rankBadge: null };
  return { ...base, rank: rankMap.get(s.rankCode) ?? null, demo: true, rankBadge: null, ...(s.viewAs ? { viewAs: true, rankLabel: rankLabelOf(s.rankCode, rankMap) } : {}) };
}

/** 這個獎銜「會員中心沒有回答」（eligibilityFor 的結果裡沒有它）：是還不知道，不是不符合。 */
export const eligibilityUnknown = (s: Session | null, code: string, elig: Map<string, boolean>): boolean => s?.kind === "central" && !!code && code !== "none" && !elig.has(code);

/** 各最低獎銜是否符合：模擬會員比對示範獎銜；中央會員向中央查詢（沒有放行就是不行；回傳裡沒有的獎銜＝會員中心沒有回答，不是不符合）。 */
export async function eligibilityFor(session: Session | null, rankMap: Map<string, Rank>, codes: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  if (!session) return out;
  if (session.kind === "central") {
    const got = await rankEligibility(session.sub, session.token, codes);
    // 有獎銜問不到：這次的「不能用」不可以當真，記在身分上，沒過關的回應會改成「請稍後再試」（api.ts）。
    if (codes.some((c) => !got.has(c))) session.unsure = session.partial = true;
    return got;
  }
  const mine = rankMap.get(session.rankCode)?.order ?? -1;
  for (const c of codes) out.set(c, c === "none" || mine >= (rankMap.get(c)?.order ?? Infinity));
  return out;
}

export function audit(db: D1Database, actor: string, action: string, type: string, id: string, detail = ""): D1PreparedStatement {
  return db
    .prepare("INSERT INTO audit_log (id, actor_sub, action, target_type, target_id, detail) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), actor, action, type, id, detail);
}

/**
 * 發一則通知給一個人（杜杜龍 2026-12-06 通知重新規劃）：一律寄給個人（不再有總部／會長共用一則），建立時就標明種類 type。
 * 不推播的種類（例如徽章）直接標成已推播；type = "task" 只用來推播／寄信提醒「有新待辦」，不會出現在通知清單。
 */
export function notify(db: D1Database, to: { sub: string }, type: NoticeType, title: string, body: string, link: string): D1PreparedStatement {
  return db
    .prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), to.sub, type, title.slice(0, 200), body.slice(0, 600), link, NOTICE_TYPES[type].push ? 0 : 1);
}

/**
 * 可合併的通知：同一個人、同一個 groupKey 在 windowMin 分鐘內已經有一則，就更新那一則（次數＋1、內容換成最新或接在後面、重新標成未讀、時間更新），
 * 沒有才新增一則。回傳兩個敘述，放進同一個 batch。
 * renotify＝更新時也重新推播、重新寄信（例如每日繳費提醒）；預設不重推（例如同一門課連續新增教材，只推第一次）。
 */
export function notifyMerged(db: D1Database, sub: string, type: NoticeType, groupKey: string, windowMin: number, title: string, body: string, link: string, append = false, renotify = false): D1PreparedStatement[] {
  const cut = new Date(Date.now() - windowMin * 60_000).toISOString();
  const now = new Date().toISOString();
  return [
    db
      .prepare(
        `UPDATE notifications SET cnt = cnt + 1, title = ?1, body = ${append ? "substr(body || '、' || ?2, 1, 600)" : "?2"}, link = ?3, read_at = NULL, created_at = ?4${renotify ? `, pushed = ${NOTICE_TYPES[type].push ? 0 : 1}, emailed_at = NULL` : ""}
         WHERE id = (SELECT id FROM notifications WHERE recipient_sub = ?5 AND group_key = ?6 AND created_at > ?7 ORDER BY created_at DESC LIMIT 1)`,
      )
      .bind(title.slice(0, 200), body.slice(0, 600), link, now, sub, groupKey, cut),
    db
      .prepare(
        `INSERT INTO notifications (id, recipient_sub, type, group_key, title, body, link, pushed, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE recipient_sub = ?2 AND group_key = ?4 AND created_at > ?10)`,
      )
      .bind(crypto.randomUUID(), sub, type, groupKey, title.slice(0, 200), body.slice(0, 600), link, NOTICE_TYPES[type].push ? 0 : 1, now, cut),
  ];
}

/** 只通知一次：同一個人、同一個 groupKey 已經有過一則（通知保存 90 天）就什麼都不做。跑完看 meta.changes 就知道這次有沒有發。 */
export function notifyOnce(db: D1Database, sub: string, type: NoticeType, groupKey: string, title: string, body: string, link: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO notifications (id, recipient_sub, type, group_key, title, body, link, pushed)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE recipient_sub = ?2 AND group_key = ?4)`,
    )
    .bind(crypto.randomUUID(), sub, type, groupKey, title.slice(0, 200), body.slice(0, 600), link, NOTICE_TYPES[type].push ? 0 : 1);
}

/** 總部（超級管理員、秘書）：登入時記在 member_contacts.is_admin。 */
export async function adminSubs(db: D1Database): Promise<string[]> {
  return (await db.prepare("SELECT member_sub FROM member_contacts WHERE is_admin = 1").all<{ member_sub: string }>()).results.map((r) => r.member_sub);
}
/** 某個中心的會長（登入時記在 member_contacts.president_center_key）。 */
export async function presidentSubs(db: D1Database, centerKey: string): Promise<string[]> {
  return (await db.prepare("SELECT member_sub FROM member_contacts WHERE president_center_key = ?").bind(centerKey).all<{ member_sub: string }>()).results.map((r) => r.member_sub);
}
/** 每人各一則（同一人只發一次）。 */
export function notifyEach(db: D1Database, subs: Iterable<string>, type: NoticeType, title: string, body: string, link: string): D1PreparedStatement[] {
  return [...new Set(subs)].map((sub) => notify(db, { sub }, type, title, body, link));
}

/** 台灣日期（YYYY-MM-DD），合併「今天」的通知用。 */
export const twDay = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);

/**
 * 發送紀錄（取代「已送出〇〇通知」回報給自己的通知；杜杜龍 2026-12-06 第 2 題）：同一人、同一個標題與連結 6 小時內只留一筆（次數累加、人數取最大）。
 */
export async function logNoticeSend(db: D1Database, actor: { sub: string; name?: string | null } | null, title: string, link: string, sent: number): Promise<void> {
  if (!actor) return;
  const cut = new Date(Date.now() - 6 * 3600_000).toISOString();
  const now = new Date().toISOString();
  const r = await db
    .prepare("UPDATE notice_log SET merged = merged + 1, sent = MAX(sent, ?1), created_at = ?2 WHERE id = (SELECT id FROM notice_log WHERE actor_sub = ?3 AND title = ?4 AND link = ?5 AND created_at > ?6 ORDER BY created_at DESC LIMIT 1)")
    .bind(sent, now, actor.sub, title.slice(0, 200), link, cut)
    .run();
  if ((r.meta?.changes ?? 0) > 0) return;
  await db.prepare("INSERT INTO notice_log (id, actor_sub, actor_name, title, link, sent) VALUES (?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), actor.sub, (actor.name ?? "").slice(0, 60), title.slice(0, 200), link, sent).run();
}


/**
 * 中央的獎銜／中心申請有結果時，通知申請人（站內通知＋手機推播；杜杜龍 2026-11-19 回報申請人沒收到通知）。
 * 中央自己的「已通知會員」只在會員中心，不會到行動大學，所以行動大學要自己發。兩個來源（審核回應、webhook）可能重複。
 * 同一個人 12 小時內只留一則（杜杜龍 2026-12-23：獎銜、中心、系統分開核准時一連收到好幾則、好幾封信）：後到的併進同一則，把項目接在後面，手機不再響一次、信也不再寄一次。
 */
export async function notifyReviewResult(db: D1Database, sub: string, what: string): Promise<void> {
  const title = (w: string) => `你的${w}申請有結果了`;
  const cut = new Date(Date.now() - 12 * 3600_000).toISOString();
  const old = await db.prepare("SELECT id, title FROM notifications WHERE recipient_sub = ? AND group_key = 'review-result' AND created_at > ? ORDER BY created_at DESC LIMIT 1").bind(sub, cut).first<{ id: string; title: string }>();
  if (!old) {
    await db.batch(notifyMerged(db, sub, "apply", "review-result", 12 * 60, title(what), "到「設定」頁看最新的獎銜與中心資料", "/settings"));
    return;
  }
  const had = (/^你的(.+)申請有結果了$/.exec(old.title)?.[1] ?? "").split("、").filter(Boolean);
  const all = [...new Set([...had, ...what.split("、")])];
  if (all.length > had.length) await db.prepare("UPDATE notifications SET title = ? WHERE id = ?").bind(title(all.join("、")), old.id).run();
}
/** 申請內容轉成文字（中央的值可能是字串或 {option, custom_text}）。 */
export const reviewText = (v: unknown): string => (v == null || v === "" ? "" : typeof v === "string" ? v : typeof v === "object" && "option" in (v as object) ? String((v as { option: unknown }).option ?? "") : String(v)).slice(0, 80);
export const REVIEW_FIELD_LABEL: Record<string, string> = { rank: "獎銜", education_center: "中心", education_system: "系統" };

/** 杜杜龍本人（管理員帳號或超級管理員）；使用統計用來排除本人的操作。 */
export const isOwnerSession = (s: Session | null): boolean => !!s && (s.role === "admin" || s.roles.includes("super_admin"));

/** 統計分析：超級管理員、總部秘書一定可以；其他職務要被超級管理員指定。 */
export async function canViewStats(ctx: Ctx, s: Session): Promise<boolean> {
  if (s.role === "admin" || ctx.permGrant) return true;
  if (!s.roles.length) return false;
  const cfg = await loadConfig(ctx.db);
  return s.roles.some((r) => cfg.statsRoles.includes(r));
}

/** 獲得徽章的通知：同一天合併成一則（杜杜龍 2026-12-06 第 9 題），不推播；內容接著列出今天拿到的徽章。 */
export function badgeNotice(db: D1Database, sub: string, a: { icon: string; name: string }): D1PreparedStatement[] {
  return notifyMerged(db, sub, "badge", `badge:${twDay()}`, 24 * 60, "獲得學習徽章", `${iconText(a.icon)} ${a.name}`, "/learning?tab=badges", true);
}

/** 重新計算會員的徽章；新取得的發站內通知，回傳完整清單。 */
export async function grantAchievements(ctx: Ctx, sub: string) {
  const { list, fresh } = await evaluateAchievements(ctx.db, sub);
  if (fresh.length) await ctx.db.batch(fresh.flatMap((a) => badgeNotice(ctx.db, sub, a)));
  return list;
}

export const ACH_TYPES = Object.keys(ACHIEVEMENT_TYPES) as AchievementType[];
export async function achievementBody(ctx: Ctx, body: Record<string, unknown>, creating: boolean) {
  const sets: [string, unknown][] = [];
  const name = text(body.name, 30);
  if (name !== undefined) {
    if (!name) fail(400, "name_required", "請輸入徽章名稱");
    sets.push(["name", name]);
  } else if (creating) fail(400, "name_required", "請輸入徽章名稱");
  const desc = text(body.description, 100);
  if (desc !== undefined) sets.push(["description", desc]);
  const icon = text(body.icon, 8);
  if (icon !== undefined) sets.push(["icon", icon || "🏅"]);
  if (creating && body.type === "material_video") fail(400, "auto_only", "清單影片徽章由系統抽選產生，請在「清單影片」分類按「重新抽選」");
  if (body.type !== undefined || creating) {
    if (typeof body.type !== "string" || !ACH_TYPES.includes(body.type as AchievementType)) fail(400, "invalid_type", "條件類型不正確");
    sets.push(["condition_type", body.type]);
  }
  if (body.threshold !== undefined || creating) {
    const n = Number(body.threshold ?? 1);
    if (!Number.isInteger(n) || n < 1 || n > 100000) fail(400, "invalid_threshold", "達成數量請輸入 1 以上的整數");
    sets.push(["threshold", n]);
  }
  if (body.unit !== undefined) {
    if (body.unit === null || body.unit === "") sets.push(["unit", null]);
    else if (typeof body.unit === "string" && (ACH_UNITS as readonly string[]).includes(body.unit)) sets.push(["unit", body.unit]);
    else fail(400, "invalid_unit", "單位不正確");
  }
  if (body.courseId !== undefined) {
    if (body.courseId === null || body.courseId === "") sets.push(["course_id", null]);
    else {
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE id = ?").bind(String(body.courseId)).first())) fail(400, "invalid_course", "找不到這門課程");
      sets.push(["course_id", body.courseId]);
    }
  }
  if (body.lessonId !== undefined && body.type !== "material_video") {
    if (body.lessonId === null || body.lessonId === "") sets.push(["lesson_id", null]);
    else {
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM lessons WHERE id = ?").bind(String(body.lessonId)).first())) fail(400, "invalid_lesson", "找不到這個教材");
      sets.push(["lesson_id", body.lessonId]);
    }
  }
  if (body.series !== undefined) {
    if (body.series === null || body.series === "") sets.push(["series", null]);
    else {
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE series = ? LIMIT 1").bind(String(body.series)).first())) fail(400, "invalid_series", "找不到這個系列卡");
      sets.push(["series", body.series]);
    }
  }
  if (creating) {
    const has = (c: string) => sets.some(([k, v]) => k === c && !!v);
    if (body.type === "target_lesson" && !has("lesson_id")) fail(400, "target_required", "請搜尋並指定一個教材");
    if (body.type === "course_completed" && !has("course_id")) fail(400, "target_required", "請搜尋並指定一張課程卡");
    if (body.type === "series_completed" && !has("series")) fail(400, "target_required", "請搜尋並指定一張系列卡");
  }
  if (body.feature !== undefined) {
    if (body.feature === null || body.feature === "") sets.push(["feature", null]);
    else if (typeof body.feature === "string" && body.feature in FEATURES) sets.push(["feature", body.feature]);
    else fail(400, "invalid_feature", "功能代碼不正確");
  }
  if (sets.some(([c, v]) => c === "condition_type" && v === "feature_used") && !sets.some(([c, v]) => c === "feature" && typeof v === "string")) fail(400, "feature_required", "請選擇要使用的功能");
  if (body.difficulty !== undefined) {
    const d = Number(body.difficulty);
    if (!Number.isInteger(d) || d < 1 || d > 3) fail(400, "invalid_difficulty", "難易度請選 1～3 顆星");
    sets.push(["difficulty", d]);
  }
  if (body.active !== undefined) sets.push(["active", body.active === true ? 1 : 0]);
  return sets;
}
export async function listAchievements(ctx: Ctx): Promise<AdminAchievement[]> {
  // 會員總數＝有任何學習、報名、訂閱、功能使用或徽章紀錄的不同會員（本系統沒有獨立的會員名冊）。
  // （D1 一個查詢最多接 5 個 UNION，所以分開查再合併。）
  const subs = new Set<string>();
  const parts = await ctx.db.batch(["member_achievements", "feature_uses", "enrollments", "lesson_progress", "learning_started", "center_subscriptions"].map((t) => ctx.db.prepare(`SELECT DISTINCT member_sub FROM ${t}`)));
  for (const r of parts) for (const x of r.results as { member_sub: string }[]) subs.add(x.member_sub);
  const total = subs.size;
  const { results } = await ctx.db
    .prepare("SELECT a.id, a.name, a.description, a.icon, a.condition_type, a.threshold, a.course_id, a.feature, a.lesson_id, a.unit, a.series, a.difficulty, a.active, (SELECT title FROM courses WHERE id = a.course_id) AS course_title, (SELECT title FROM lessons WHERE id = a.lesson_id) AS lesson_title, (SELECT COUNT(*) FROM member_achievements m WHERE m.achievement_id = a.id) AS earned_count FROM achievements a ORDER BY a.sort_order, a.created_at")
    .all<{ difficulty: number; id: string; name: string; description: string; icon: string; condition_type: AchievementType; threshold: number; course_id: string | null; feature: string | null; lesson_id: string | null; unit: string | null; series: string | null; lesson_title: string | null; active: number; course_title: string | null; earned_count: number }>();
  return results.map((r) => ({ id: r.id, name: r.name, description: r.description, icon: r.icon, type: r.condition_type, threshold: r.threshold, courseId: r.course_id, feature: r.feature, unit: r.unit, series: r.series, lessonId: r.lesson_id, lessonTitle: r.lesson_title, courseTitle: r.course_title, active: r.active === 1, earnedCount: r.earned_count, difficulty: (r.difficulty >= 1 && r.difficulty <= 3 ? r.difficulty : 2) as 1 | 2 | 3, memberTotal: total }));
}

/** 刪除一位會員在本 App 的所有資料。 */
export async function purgeMember(db: D1Database, sub: string, actor: string, action: string): Promise<void> {
  await db.prepare("DELETE FROM push_subscriptions WHERE member_sub = ?").bind(sub).run();
  await db.batch([
    db.prepare("DELETE FROM comment_likes WHERE liker_sub = ?").bind(sub),
    db.prepare("DELETE FROM member_hglobal WHERE member_sub = ?").bind(sub), // 是不是寰宇（串接指令 2026-12-16.1）
    db.prepare("DELETE FROM course_comments WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM locker_comments WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM channel_subs WHERE member_sub = ? OR owner_sub = ?").bind(sub, sub), // 頻道訂閱（杜杜龍 2026-12-17）
    db.prepare("DELETE FROM locker_item_likes WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM comment_blocks WHERE member_sub = ? OR blocked_sub = ?").bind(sub, sub),
    db.prepare("DELETE FROM comment_reports WHERE reporter_sub = ?").bind(sub),
    db.prepare("DELETE FROM lesson_progress WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM learning_started WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM feature_uses WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM center_views WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM series_views WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM lesson_watch WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM course_opens WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM lesson_likes WHERE member_sub = ?").bind(sub), // 首頁短影音的教材讚（2026-12-21）
    db.prepare("DELETE FROM reel_events WHERE sub = ?").bind(sub),
    db.prepare("DELETE FROM member_devices WHERE member_sub = ?").bind(sub), // 裝置登記（2026-12-22）
    db.prepare("DELETE FROM enrollments WHERE member_sub = ?").bind(sub),
    // 審核員／窗口收到的「有新的報名待審核」等通知連到這位會員的報名紀錄，報名紀錄刪除前先清掉，免得點了找不到。
    db.prepare("DELETE FROM notifications WHERE (link LIKE '/admin/orders/%' AND substr(link, 15) IN (SELECT id FROM orders WHERE member_sub = ?1)) OR (link LIKE '/orders/%' AND substr(link, 9) IN (SELECT id FROM orders WHERE member_sub = ?1))").bind(sub),
    db.prepare("DELETE FROM orders WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM notifications WHERE recipient_sub = ?").bind(sub),
    db.prepare("DELETE FROM notice_log WHERE actor_sub = ?").bind(sub),
    db.prepare("DELETE FROM member_achievements WHERE member_sub = ?").bind(sub),
    db.prepare("DELETE FROM member_contacts WHERE member_sub = ?").bind(sub),
    // 通知送達、寄信、每月報告的紀錄與偏好（2026-12-23）
    ...["push_log", "mail_log", "task_remind", "mail_prefs", "monthly_reports"].map((t) => db.prepare(`DELETE FROM ${t} WHERE member_sub = ?`).bind(sub)),
    // 審核紀錄（中央串接指令 2026-11-22.4 三、16）：待審的直接刪；已處理的只清掉姓名與申請內容快照，整筆紀錄（結果、時間、審核者）保留。
    db.prepare("DELETE FROM review_log WHERE applicant_sub = ? AND status = 'pending'").bind(sub),
    db.prepare("UPDATE review_log SET applicant_name = '', from_text = '', to_text = '', final_text = '' WHERE applicant_sub = ?").bind(sub),
    db.prepare("DELETE FROM sessions WHERE member_sub = ?").bind(sub),
    audit(db, actor, action, "member", sub),
  ]);
  forgetMember(sub);
}

/**
 * 本站記的會員名稱跟著會員中心的本名走（杜杜龍 2026-12-12「以中央會員為主要依據」）：每次排程挑 100 位最久沒核對的，
 * 向會員中心讀本名（legal_name）寫回 member_profiles.name；會員中心說沒填＝清成空白（畫面顯示「（未填本名）」），查不到（失敗）就不動、下次再試。
 */
export async function refreshProfileNames(env: Env): Promise<number> {
  const { lookupLegalNames, knownLegalName } = await import("../central-lookups.ts");
  const { results } = await env.DB.prepare("SELECT sub, name FROM member_profiles WHERE sub NOT LIKE 'demo-%' AND (name_checked_at IS NULL OR name_checked_at < datetime('now', '-1 day')) ORDER BY name_checked_at IS NOT NULL, name_checked_at LIMIT 100").all<{ sub: string; name: string }>();
  if (!results.length || !env.CENTRAL_SERVICE_SECRET) return 0;
  await lookupLegalNames(env.CENTRAL_SERVICE_SECRET, results.map((r) => r.sub));
  // 保險：整批沒有任何一位讀到本名，多半是會員中心沒開放本名欄位或暫時異常，這批先不動，免得把所有名字清空。
  if (results.length >= 5 && !results.some((r) => knownLegalName(r.sub))) return 0;
  const stmts = [];
  for (const r of results) {
    const legal = knownLegalName(r.sub);
    if (legal === undefined) continue;
    stmts.push(env.DB.prepare("UPDATE member_profiles SET name = ?2, name_checked_at = datetime('now') WHERE sub = ?1").bind(r.sub, legal.slice(0, 60)));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return stmts.length;
}

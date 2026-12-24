import { centerKey } from "./central.ts";
import type { D1Database, Env } from "./d1.ts";
import { DEFAULT_SHARE_SETTINGS, lessonShareLine, parseClipAt, type ShareSettings } from "./contract.ts";
import { gjThumbUrl, isGjId } from "./contract/ganjing.ts";
import { ytThumbOf } from "./core/course-admin.ts";
import { autoSharerInfo, nameKey as sharerKey } from "./core/sharers.ts";
import { parseExtraSharers } from "./core/course-fields.ts";
import { ranks } from "./core/base.ts";
import { HQ_SLUG, RESERVED_SLUGS, urlNameVariants } from "./short-links.ts";
import { loadConfig } from "./ui-config.ts";
import { recipeByShortPath } from "./recipes.ts";
import { allBrands, brandCounts, resolveTagKey } from "./core/files.ts";
import { FM_NAME } from "./contract/files.ts";
import { reelByCode } from "./core/reel-codes.ts";

const SITE = "寰宇行動大學";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * 分享預覽（LINE、Facebook…讀的是網頁原始碼，不會執行 JavaScript）：
 * 把 index.html 的標題與分享標籤換成指定內容。
 */
export function withShareMeta(html: string, m: { title: string; description: string; url: string; image: string }): string {
  const t = esc(m.title);
  const d = esc(m.description);
  const tags = [
    `<meta name="description" content="${d}"/>`,
    `<meta property="og:site_name" content="${SITE}"/>`,
    `<meta property="og:type" content="website"/>`,
    `<meta property="og:title" content="${t}"/>`,
    `<meta property="og:description" content="${d}"/>`,
    `<meta property="og:url" content="${esc(m.url)}"/>`,
    `<meta property="og:image" content="${esc(m.image)}"/>`,
    `<meta name="twitter:card" content="summary"/>`,
  ].join("");
  const stripped = html.replace(/<meta (?:name="(?:description|twitter:card)"|property="og:[a-z_:]+")[^>]*>/g, "");
  return stripped.replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`).replace("</head>", `${tags}</head>`);
}

/** 中心的分享標題名稱：去掉數字代碼，結尾補「中心」（已以「中心」或「教育中心」結尾的先去掉，避免重複；杜杜龍 2026-11-15 指定預設為 XX中心）。「南京 062」→「南京中心」、「美國洛杉磯」→「美國洛杉磯中心」、「台北中心」→「台北中心」。 */
export function centerShareName(label: string): string {
  // 杜杜龍 2026-11-17：取消「自動在後面加中心二個字」，中央的名稱怎麼寫就怎麼顯示（只拿掉尾巴的數字代碼）。
  return label.replace(/\s*\d+\s*$/, "").trim() || label;
}

/** 分享標題用的中心名稱：有自訂名稱就用自訂，沒有用預設格式。 */
export async function centerDisplayName(db: D1Database, label: string): Promise<string> {
  const r = await db.prepare("SELECT display_name AS n FROM center_names WHERE center_key = ?").bind(centerKey(label)).first<{ n: string }>().catch(() => null);
  return r?.n?.trim() || centerShareName(label);
}

/** 中心的分享內容（杜杜龍 2026-11-16）：名稱與地址。 */
export async function centerShareParts(db: D1Database, label: string): Promise<{ name: string; address: string }> {
  const name = await centerDisplayName(db, label);
  const a = await db.prepare("SELECT address AS a FROM center_info WHERE center_key = ?").bind(centerKey(label)).first<{ a: string }>().catch(() => null);
  return { name, address: a?.a?.trim() ?? "" };
}

type ShareMeta = { title: string; description: string; url: string; image: string; /** 網址指到某一個教材時的教材編號。 */ lessonId?: string };

/** 分享預設值（設定頁「分享預設值」，超級管理員編輯）。 */
const shareCfg = async (db: D1Database): Promise<ShareSettings> => (await loadConfig(db).catch(() => null))?.share ?? DEFAULT_SHARE_SETTINGS;
/** 預覽卡的第一行（杜杜龍 2026-11-26 一律格式）：「課程／系列／中心名稱 | 寰宇行動大學 🎓」。 */
export const titleOf = (S: ShareSettings, name: string) => `${name}${S.titleSeparator}${S.siteName}${S.titleBadge && !S.siteName.includes(S.titleBadge) ? ` ${S.titleBadge}` : ""}`;
const randomQuote = async (db: D1Database) => (await db.prepare("SELECT body FROM quotes ORDER BY RANDOM() LIMIT 1").first<{ body: string }>().catch(() => null))?.body?.trim() || "";

/** 預覽卡片的備註（杜杜龍 2026-11-26）：課程、系列、分類＝一句隨機學習金句（每次被讀取都重新抽，LINE 重新抓取時就會換一句）；金句關閉或沒有金句才用備用文字。中心卡的第二行是地址（見 centerCard）。 */
async function describe(db: D1Database, S: ShareSettings, _address = ""): Promise<string> {
  const quote = S.showQuote ? await randomQuote(db) : "";
  return quote || S.fallbackDescription || S.siteName;
}

/**
 * 中心的預覽卡片（杜杜龍 2026-11-26）：標題＝中心名稱；**第二行固定顯示地址**（「📍 地址」，不是學習金句）；
 * 中心沒填地址（或設定關閉地址）時才退回學習金句／備用文字。label＝null 表示總部（沒有主辦中心），沒有地址，用金句。
 */
async function centerCard(db: D1Database, S: ShareSettings, label: string | null): Promise<{ name: string; description: string }> {
  if (!label) return { name: S.hqName, description: await describe(db, S) };
  const p = await centerShareParts(db, label);
  const addr = S.showAddress && p.address ? `${S.addressIcon ? `${S.addressIcon} ` : ""}${p.address}` : "";
  return { name: p.name, description: addr || (await describe(db, S)) };
}

const clip = (v: string | null | undefined, n = 60) => (v ?? "").trim().slice(0, n);
/**
 * 中心的預覽卡片圖（杜杜龍 2026-12-09 回報 LINE 分享自強中心短網址縮圖變成網站圖示）：
 * 一律用「中心封面照片」（＝中心頁上方輪播、編輯 › 設定 › 封面輪播照片、相簿「中心封面照片」同一份，cover_media scope='cover' 的第一張）；
 * 沒有封面照片才用舊的 center_art 裁切封面／EDM；都沒有用網站圖示。以 center_key 查（短網址存的是中心標籤，例如「自強中心 061」）。
 */
async function centerOgArt(db: D1Database, label: string): Promise<{ k: string | null; v: string | number | null }> {
  const key = centerKey(label);
  const photo = await db.prepare("SELECT r2_key AS k FROM cover_media WHERE owner_kind = 'center' AND scope = 'cover' AND kind = 'image' AND center_key = ? ORDER BY position LIMIT 1").bind(key).first<{ k: string }>().catch(() => null);
  if (photo?.k) return { k: photo.k, v: photo.k.split("/").pop()!.slice(0, 8) };
  const art = await db.prepare("SELECT COALESCE(cover_key, edm_key) AS k, art_version AS v FROM center_art WHERE center_key = ?").bind(key).first<{ k: string; v: number }>().catch(() => null);
  return { k: art?.k ?? null, v: art?.v ?? null };
}
/**
 * 網站的預覽卡片圖（首頁、沒有封面、封面失聯時）：深綠底色鋪滿整張的橫圖，中間是「書本幼苗」（杜杜龍 2026-12-24：
 * 「預覽資訊卡的圖示很醜，滿版的底色才是對的」；原本用圓角的 App 圖示 icon-512.png，LINE 會在四角露出白底、兩側糊成一片）。
 * 圖案都在中間的正方形裡，有些 App 裁成方形也完整。預覽卡一律用這張，不可以用圓角透明的 App 圖示。
 * LINE 會把同一個網址的舊圖記很久：以後換圖就把 v 加 1（embed-static.mjs 的 og:image 一起改）。
 */
export const SITE_CARD = "/share-card.jpg?v=1";
const pubImage = (origin: string, k: string | null | undefined, v: string | number | null | undefined) => (k ? `${origin}/api/v2/media/pub?k=${encodeURIComponent(k)}&v=${encodeURIComponent(String(v ?? 0))}&og=1` : `${origin}${SITE_CARD}`) /* og=1：一律給 JPEG（LINE 看不懂 AVIF，杜杜龍 2026-12-08） */;

/** 縮寫 → {現在的縮寫, 種類, 值}；改名前的舊縮寫（別名）也認得，但回傳現在的縮寫，預覽網址永遠是最新的（杜杜龍 2026-11-26）。 */
async function slugRow(db: D1Database, slug: string, kind?: string): Promise<{ slug: string; kind: string; value: string } | null> {
  const cond = kind ? " AND kind = ?" : "";
  const bind = kind ? [slug, kind] : [slug];
  const now = await db.prepare(`SELECT slug, kind, value FROM short_links WHERE slug = ? COLLATE NOCASE${cond}`).bind(...bind).first<{ slug: string; kind: string; value: string }>();
  if (now) return now;
  const old = await db.prepare(`SELECT kind, value FROM short_link_aliases WHERE slug = ? COLLATE NOCASE${cond}`).bind(...bind).first<{ kind: string; value: string }>().catch(() => null);
  if (!old) return null;
  const cur = await db.prepare("SELECT slug FROM short_links WHERE kind = ? AND value = ?").bind(old.kind, old.value).first<{ slug: string }>();
  return cur ? { slug: cur.slug, kind: old.kind, value: old.value } : null;
}

/** 教材的預覽圖：手動上傳＞影片固定縮圖＞YouTube 縮圖；都沒有回 null。 */
function lessonImage(origin: string, l: { cover_key: string | null; frame_key: string | null; art_version: number; media_type: string; media_ref: string | null }): string | null {
  const yt = ytThumbOf(l.media_type, l.media_ref);
  return l.cover_key ? pubImage(origin, l.cover_key, l.art_version) : l.frame_key ? pubImage(origin, l.frame_key, 0) : l.media_type === "mux" && isGjId(l.media_ref) ? `${origin}${gjThumbUrl(l.media_ref!, true)}` : yt ? yt.replace("/mqdefault.jpg", "/hqdefault.jpg") : null;
}
/** 短影音擷取不到畫面時的備用圖：這個教材原本的預覽圖，沒有就網站圖示（只給已上架課程的教材）。 */
export async function lessonImageUrl(db: D1Database, origin: string, id: string): Promise<string> {
  const l = await db
    .prepare("SELECT l.cover_key, l.frame_key, l.art_version, l.media_type, l.media_ref FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ? AND c.status = 'published' AND c.view_scope NOT LIKE 'link_%'")
    .bind(id)
    .first<Parameters<typeof lessonImage>[1]>()
    .catch(() => null);
  return (l && lessonImage(origin, l)) || `${origin}${SITE_CARD}`;
}

/**
 * 教材分享網址（課程網址?教材永久編號，例 /15-Percent/202612?3；舊的 ?lesson=教材id 也認得）的預覽卡（杜杜龍 2026-12-19）：
 * 標題＝「課程 – 教材 – 上台者獎銜」（contract 的 lessonShareLine，和分享文字第一行同一個）；
 * 圖＝這一個教材的封面（和畫面同一套順位：手動上傳＞影片固定縮圖（指定的那一格或自動截圖）＞YouTube 縮圖），都沒有才用課程封面。
 * 網址沒帶教材編號、找不到教材、是區塊標題：回 null＝照課程的預覽卡。
 */
async function lessonCard(db: D1Database, env: Env | undefined, courseId: string, courseTitle: string, url: URL): Promise<{ id: string; title: string; image: string | null; query: string } | null> {
  const first = url.search.slice(1).split("&")[0] ?? "";
  const byId = url.searchParams.get("lesson");
  const no = /^\d{1,6}$/.test(first) ? Number(first) : 0;
  if (!no && !byId) return null;
  const cols = "l.id, l.title, l.kind, l.sharer, l.sharer_rank, l.extra_sharers, l.media_type, l.media_ref, l.cover_key, l.frame_key, l.art_version";
  type L = { id: string; title: string; kind: string; sharer: string; sharer_rank: string; extra_sharers: string; media_type: string; media_ref: string | null; cover_key: string | null; frame_key: string | null; art_version: number };
  let l: L | null = null;
  if (no) {
    l = await db.prepare(`SELECT ${cols} FROM lesson_share_nos n JOIN lessons l ON l.id = n.lesson_id WHERE n.course_id = ? AND n.no = ? AND l.course_id = ?`).bind(courseId, no, courseId).first<L>().catch(() => null);
    // 還沒配過永久編號的課：編號＝畫面上的序號（不含區塊標題），和 share-nos.ts 第一次配號的規則一樣。
    if (!l && !(await db.prepare("SELECT 1 AS x FROM lesson_share_nos WHERE course_id = ? LIMIT 1").bind(courseId).first().catch(() => null)))
      l = await db.prepare(`SELECT ${cols} FROM lessons l WHERE l.course_id = ? AND l.kind <> 'section' AND l.is_full = 0 ORDER BY l.position LIMIT 1 OFFSET ?`).bind(courseId, no - 1).first<L>().catch(() => null);
  } else l = await db.prepare(`SELECT ${cols} FROM lessons l WHERE l.id = ? AND l.course_id = ?`).bind(byId, courseId).first<L>().catch(() => null);
  if (!l || l.kind === "section") return null;
  const people = [{ name: l.sharer, rank: l.sharer_rank }, ...parseExtraSharers(l.extra_sharers).map((x) => ({ name: x.name, rank: x.rank }))].filter((x) => x.name.trim());
  // 獎銜：教材手動指定的優先；沒指定就用已綁定會員／預設基本資料的（和畫面同一套，autoSharerInfo）。讀不到就只寫名字。
  const [rankMap, auto] = await Promise.all([ranks(db).catch(() => new Map<string, { name: string }>()), env && people.length ? autoSharerInfo(db, env, people.map((x) => x.name)).catch(() => new Map<string, { rankName: string; legal?: string }>()) : Promise.resolve(new Map<string, { rankName: string; legal?: string }>())]);
  const sharers = people.map((x) => ((a) => ({ name: x.name, shown: a?.legal, rankName: rankMap.get(x.rank)?.name || (!x.rank && a?.rankName) || "" }))(auto.get(sharerKey(x.name.trim()))));
  return { id: l.id, title: lessonShareLine(courseTitle, l.title, sharers), image: lessonImage(url.origin, l), query: no ? `?${no}` : `?lesson=${encodeURIComponent(l.id)}` };
}
/** 課程的預覽卡套上教材（有的話）：標題、圖、網址換成教材的。 */
async function withLesson(db: D1Database, env: Env | undefined, m: ShareMeta, courseId: string, courseTitle: string, url: URL | undefined): Promise<ShareMeta> {
  const lc = url ? await lessonCard(db, env, courseId, courseTitle, url).catch(() => null) : null;
  return lc ? { ...m, lessonId: lc.id, title: lc.title, url: `${m.url}${lc.query}`, image: lc.image ?? m.image } : m;
}

/** 檔案下載的標籤網址（/tag/…，杜杜龍 2026-12-21）：標題「名稱 圖示 夥伴頻道共享」（杜杜龍 2026-12-21 改）、備註是檔案數，圖用標籤的 Logo。 */
async function tagMeta(db: D1Database, parts: string[], url: string, origin: string): Promise<ShareMeta | null> {
  const id = await resolveTagKey(db, parts).catch(() => null);
  const b = id ? (await allBrands(db)).find((x) => x.id === id) : null;
  if (!b) return null;
  const [S, counts] = await Promise.all([shareCfg(db), brandCounts(db)]);
  const n = Object.values(counts.get(b.id) ?? {}).reduce((t, x) => t + (x ?? 0), 0);
  return { title: titleOf(S, `${b.name}${b.emoji ? ` ${b.emoji}` : ""} ${FM_NAME}`), description: n ? `共 ${n} 個檔案` : FM_NAME, url, image: pubImage(origin, b.logo_key, b.art_version) };
}

/** 短網址的分享預覽：中心＝中心的預覽卡片；分類／系列＝標題 {名稱}＋站名、備註是隨機學習金句。找不到短網址回 null。 */
export async function shortLinkMeta(db: D1Database, slug: string, origin: string): Promise<ShareMeta | null> {
  const row = await slugRow(db, slug);
  if (!row) return null;
  const S = await shareCfg(db);
  // 預覽圖：系列有上傳 EDM 就用 EDM；中心優先用「裁切好的 16:9 封面」（杜杜龍指定的位置），沒有封面才用整張 EDM；都沒有用網站圖示。
  const art =
    row.kind === "series"
      ? await db.prepare("SELECT edm_key AS k, art_version AS v FROM series_art WHERE series = ?").bind(row.value).first<{ k: string; v: number }>().catch(() => null)
      : row.kind === "center"
        ? await centerOgArt(db, row.value)
        : null;
  const image = pubImage(origin, art?.k, art?.v);
  const url = `${origin}/${row.slug}`;
  if (row.kind === "center") {
    const card = await centerCard(db, S, row.value);
    return { title: titleOf(S, card.name), description: card.description, url, image };
  }
  return { title: titleOf(S, row.value), description: await describe(db, S), url, image };
}

/** 課程專屬網址（/中心縮寫或 hq/編號）的分享預覽：標題與備註跟「主辦中心」的預覽卡片一致（總部主辦用總部名稱），圖用課程封面。找不到回 null。 */
export async function courseUrlMeta(db: D1Database, slug: string, name: string, origin: string, url?: URL, env?: Env): Promise<ShareMeta | null> {
  // 中心縮寫（照設定的大小寫顯示、輸入不分大小寫）或總部的 hq。
  const hq = slug.toLowerCase() === HQ_SLUG;
  // 素材的第二層網址：/系列縮寫/素材名稱（改名前的舊名稱也認得）。
  const serRow = hq ? null : await slugRow(db, slug, "series");
  if (serRow) {
    const m =
      (await db.prepare("SELECT id, mat_url AS n, title AS t, host_unit AS h, host_center_key AS hk, COALESCE(cover_key, edm_key) AS k, art_version AS v FROM courses WHERE series = ? AND mat_url = ? COLLATE NOCASE AND status = 'published'").bind(serRow.value, name).first<{ id: string; n: string; t: string; h: string; hk: string | null; k: string | null; v: number }>()) ??
      (await db.prepare("SELECT c.id AS id, c.mat_url AS n, c.title AS t, c.host_unit AS h, c.host_center_key AS hk, COALESCE(c.cover_key, c.edm_key) AS k, c.art_version AS v FROM material_url_aliases a JOIN courses c ON c.id = a.course_id WHERE a.series = ? AND a.name = ? COLLATE NOCASE AND c.status = 'published'").bind(serRow.value, name).first<{ id: string; n: string; t: string; h: string; hk: string | null; k: string | null; v: number }>());
    if (!m) return null;
    const S = await shareCfg(db);
    return withLesson(db, env, { title: titleOf(S, m.t), description: await describe(db, S), url: `${origin}/${serRow.slug}/${m.n}`, image: pubImage(origin, m.k, m.v) }, m.id, m.t, url);
  }
  const center = hq ? null : await slugRow(db, slug, "center");
  if (!hq && !center) return null;
  const vs = urlNameVariants(name);
  const cols = "SELECT id, url_name AS n, title AS t, COALESCE(cover_key, edm_key) AS k, art_version AS v FROM courses WHERE";
  const c = await (center
    ? db.prepare(`${cols} host_center_key = ? AND url_name COLLATE NOCASE IN (${vs.map(() => "?").join(",")}) AND status = 'published'`).bind(centerKey(center.value), ...vs)
    : db.prepare(`${cols} host_center_key IS NULL AND url_name COLLATE NOCASE IN (${vs.map(() => "?").join(",")}) AND status = 'published'`).bind(...vs)
  ).first<{ id: string; n: string; t: string; k: string | null; v: number }>();
  let hit = c;
  if (!hit) {
    // 改名前的舊網址（別名）：預覽照常給，網址用目前的新網址。
    hit = await db
      .prepare(`SELECT c.id AS id, c.url_name AS n, c.title AS t, COALESCE(c.cover_key, c.edm_key) AS k, c.art_version AS v FROM course_url_aliases a JOIN courses c ON c.id = a.course_id WHERE a.scope = ? AND a.url_name COLLATE NOCASE IN (${vs.map(() => "?").join(",")}) AND c.status = 'published' AND c.url_name IS NOT NULL`)
      .bind(center ? centerKey(center.value) : "", ...vs)
      .first<{ id: string; n: string; t: string; k: string | null; v: number }>()
      .catch(() => null);
  }
  if (!hit) return null;
  const S = await shareCfg(db);
  return withLesson(db, env, { title: titleOf(S, hit.t), description: await describe(db, S), url: `${origin}/${center ? center.slug : HQ_SLUG}/${hit.n}`, image: pubImage(origin, hit.k, hit.v) }, hit.id, hit.t, url);
}

/**
 * 分享預覽的單一入口（LINE 等不會執行 JavaScript，所以要由伺服器依網址帶出標題與圖）：
 * 所有會被分享出去的網址形狀都在這裡處理，新增網址形狀時加在這一個函式：
 *   /{縮寫}（分類／系列／中心短網址）、/{中心縮寫或hq}/{名字-001}（課程專屬網址）、
 *   /courses?center=…&category=…（沒設短網址的中心／分類）、/series/{系列名}、/course/{編號}、/learn/{課程}/{章節}。
 * 課程、章節只處理「已上架」的（未上架／封存一律用預設，避免洩漏未公開的名稱）；單堂課程與章節一律用它主辦中心的預覽卡片。找不到回 null＝維持預設標籤。
 */
/** 食譜的預覽卡（杜杜龍 2026-11-26）：同一格式——標題＝食譜名稱＋分隔符號＋站名＋圖示，第二行＝隨機學習金句，圖＝食譜第一張照片。只處理已發佈的食譜。 */
async function recipeMeta(db: D1Database, id: string, url: string, origin: string): Promise<ShareMeta | null> {
  const r = await db
    .prepare("SELECT r.title AS t, (SELECT m.r2_key FROM cover_media m WHERE m.owner_kind = 'course' AND m.owner_key = 'rcp:' || r.id AND m.kind = 'image' ORDER BY m.position LIMIT 1) AS k FROM recipes r WHERE r.id = ? AND r.status = 'published'")
    .bind(id)
    .first<{ t: string; k: string | null }>()
    .catch(() => null);
  if (!r) return null;
  const S = await shareCfg(db);
  // 縮圖＝食譜封面照片（第一張），一律轉成 JPEG 讓 LINE 讀得到（v＝照片檔名，換封面時網址跟著變，LINE 才會重抓）。
  return { title: titleOf(S, r.t), description: await describe(db, S), url, image: r.k ? `${origin}/api/v2/recipes/${id}/cover?v=${encodeURIComponent(r.k.split("/").pop()!.slice(0, 12))}` : `${origin}${SITE_CARD}` };
}

/**
 * 預設預覽卡（杜杜龍 2026-12-08：全站統一）：找不到對應內容的網址（首頁、草稿或未上架的課程、其他頁面）也一樣——
 * 第一行「寰宇行動大學 🎓」、第二行隨機學習金句、圖用網站圖示；不顯示未上架課程的名稱。
 */
export async function defaultShareMeta(db: D1Database, url: URL): Promise<ShareMeta> {
  const S = await shareCfg(db);
  const title = `${S.siteName}${S.titleBadge && !S.siteName.includes(S.titleBadge) ? ` ${S.titleBadge}` : ""}`;
  return { title, description: await describe(db, S), url: `${url.origin}${url.pathname}${url.search}`, image: pubImage(url.origin, null, null) };
}

export async function resolveShareMeta(db: D1Database, url: URL, env?: Env): Promise<ShareMeta | null> {
  const origin = url.origin;
  const path = url.pathname;
  const tag = /^\/tag\/([^/]{1,40})(?:\/([^/]{1,40}))?\/?$/.exec(path);
  if (tag) return tagMeta(db, [tag[1]!, tag[2] ?? ""], `${origin}${path}`, origin);
  const rcp = /^\/recipe\/([a-z0-9]{6,16})$/.exec(path);
  if (rcp) return recipeMeta(db, rcp[1]!, `${origin}${path}`, origin);
  // 短影音分享網址（杜杜龍 2026-12-22）：/reel/課程網址/教材永久編號?at=秒-密碼 → 預覽卡和課程頁分享那個教材完全一樣（標題、上台者、縮圖），網址維持 /reel/…。
  // /reel/代碼（早上預覽版的舊格式）：照樣認得。
  const reel = /^\/reel\/(.+?)\/?$/.exec(path);
  if (reel) {
    const segs = reel[1]!.split("/");
    let inner: URL | null = null;
    if (segs.length === 1) {
      const r = await reelByCode(db, segs[0]!).catch(() => null);
      const cid = r ? await db.prepare("SELECT course_id AS c FROM lessons WHERE id = ?").bind(r.id).first<{ c: string }>().catch(() => null) : null;
      if (r && cid) inner = new URL(`${origin}/course/${encodeURIComponent(cid.c)}?lesson=${encodeURIComponent(r.id)}`);
    } else if (segs.length <= 3 && (segs.length === 2 || /^\d{1,6}$/.test(segs[2]!))) {
      const lessonQ = url.searchParams.get("lesson");
      const q = segs[2] ? `?${segs[2]}` : lessonQ ? `?lesson=${encodeURIComponent(lessonQ)}` : "";
      inner = new URL(`${origin}/${segs[0]}/${segs[1]}${q}`);
    }
    const m = inner && !inner.pathname.startsWith("/reel/") ? await resolveShareMeta(db, inner, env) : null;
    if (!m) return null;
    // 圖＝這一段影片的畫面（杜杜龍 2026-12-22，core/reel-frames.ts），不用整支影片的預設縮圖；網址沒帶秒數與密碼（舊網址）就用教材原本的封面。密碼對不對由拿圖的網址檢查（core/reel-pass.ts）。
    const at = parseClipAt(url.searchParams.get("at"));
    const clipImage = m.lessonId && at?.pass ? `${origin}/api/v2/reels/frame?id=${encodeURIComponent(m.lessonId)}&at=${at.start}-${at.pass}` : null;
    return { ...m, image: clipImage ?? m.image, url: `${origin}${path}${url.search}` };
  }
  const rnum = /^\/([A-Za-z-]{2,20})\/(\d{3,9})$/.exec(path);
  if (rnum) {
    const id = await recipeByShortPath(db, rnum[1]!, rnum[2]!);
    if (id) return recipeMeta(db, id, `${origin}${path}`, origin);
  }
  const short = /^\/([A-Za-z0-9-]{2,30})$/.exec(path);
  if (short && (short[1]!.toLowerCase() === HQ_SLUG || !RESERVED_SLUGS.has(short[1]!.toLowerCase()))) return shortLinkMeta(db, short[1]!, origin); // /hq＝寰宇總部中心頁（杜杜龍 2026-12-09）
  const courseUrl = /^\/([A-Za-z0-9-]{2,30})\/([A-Za-z0-9-]{1,80})$/.exec(path);
  const first = courseUrl?.[1]?.toLowerCase() ?? "";
  if (courseUrl && (first === HQ_SLUG || !RESERVED_SLUGS.has(first)) && first !== "series") return courseUrlMeta(db, courseUrl[1]!, courseUrl[2]!, origin, url, env);

  if (path === "/courses") {
    const center = clip(url.searchParams.get("center"));
    const category = clip(url.searchParams.get("category"));
    if (!center && !category) return null;
    const S = await shareCfg(db);
    const card = center ? await centerCard(db, S, center) : null;
    const art = center ? await centerOgArt(db, center) : null;
    return { title: titleOf(S, [card?.name, category].filter(Boolean).join("・")), description: card ? card.description : await describe(db, S), url: `${origin}${path}${url.search}`, image: pubImage(origin, art?.k, art?.v) };
  }

  const series = /^\/series\/(.+)$/.exec(path);
  if (series) {
    let name = "";
    try {
      name = clip(decodeURIComponent(series[1]!));
    } catch {
      return null;
    }
    if (!name) return null;
    const S = await shareCfg(db);
    const art = await db.prepare("SELECT edm_key AS k, art_version AS v FROM series_art WHERE series = ?").bind(name).first<{ k: string; v: number }>().catch(() => null);
    return { title: titleOf(S, name), description: await describe(db, S), url: `${origin}${path}`, image: pubImage(origin, art?.k, art?.v) };
  }

  const course = /^\/course\/([\w-]+)$/.exec(path);
  const lesson = /^\/learn\/([\w-]+)\/([\w-]+)$/.exec(path);
  const rawId = course?.[1] ?? lesson?.[1];
  if (rawId) {
    // /course/流水號（例如 /course/135，沒有系列／中心網址的課程）：數字先當課程編號 course_no 找（杜杜龍 2026-12-08：以前只認內部編號，LINE 預覽退回只剩站名）。
    const byNo = /^\d{1,9}$/.test(rawId) ? await db.prepare("SELECT id FROM courses WHERE course_no = ?").bind(Number(rawId)).first<{ id: string }>().catch(() => null) : null;
    const courseId = byNo?.id ?? rawId;
    const c = await db
      .prepare("SELECT title AS t, COALESCE(cover_key, edm_key) AS k, art_version AS v FROM courses WHERE id = ? AND status = 'published'")
      .bind(courseId)
      .first<{ t: string; k: string | null; v: number }>()
      .catch(() => null);
    if (!c) return null;
    const l = lesson ? await db.prepare("SELECT 1 AS ok FROM lessons WHERE id = ? AND course_id = ?").bind(lesson[2], courseId).first<{ ok: number }>().catch(() => null) : null;
    if (lesson && !l) return null;
    const S = await shareCfg(db);
    // 單堂課程與章節的預覽：標題用「課程名稱」（杜杜龍 2026-11-26），不再用主辦中心名稱。
    const meta = { title: titleOf(S, c.t), description: await describe(db, S), url: `${origin}${path}`, image: pubImage(origin, c.k, c.v) };
    return course ? withLesson(db, env, meta, courseId, c.t, url) : meta;
  }
  return null;
}

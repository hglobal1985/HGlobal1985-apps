import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { allPeople, resolveCoupleKnown, lookupAvatar, lookupLegalNames, lookupPeople, lookupUplines, lookupSharerRank, lookupSharerTitles, personKey, prefetchMemberFields, type Person } from "../central.ts";
import { hglobalOf } from "./member-hglobal.ts";
import type { Env } from "../d1.ts";
import { parseExtraSharers } from "./course-fields.ts";
import { ranks } from "./base.ts";
import { isFounder } from "./founder.ts";
import { parseCrop, pubUrl } from "./course-admin.ts";
import type { SharerPhoto, SharerPhotoItem } from "../contract.ts";

/** 分享者名字的比對鍵：去掉所有空白、轉小寫（「余 鴻」＝「余鴻」）。 */
export const nameKey = (s: string): string => s.replace(/\s+/g, "").toLowerCase();

/**
 * 「上台」算哪些教材（杜杜龍 2026-12-10：「我」頁上台與課程頁「我的上台」兩邊要同步）：章節，或不是試看片段的其他教材。
 * 「我」頁上台（GET /people 的 sharer）與課程頁「我的上台」（GET /my/success-path）一律用這一份判斷，不可各寫一份。
 */
export const stageLessonSql = (a: string) => `(${a}.kind <> 'section' AND ${a}.media_type <> 'demo')`;
export const isStageLesson = (r: { kind: string; media_type: string }) => r.kind !== "section" && r.media_type !== "demo";

/** 所有課程裡出現過的分享者（主分享者＋其他分享者）：名字鍵 → { 顯示名, 出現在哪些課程與幾堂 }。 */
export async function sharerIndex(db: D1Database): Promise<Map<string, { name: string; courses: Set<string>; lessons: number }>> {
  const { results } = await db.prepare("SELECT course_id, sharer, extra_sharers FROM lessons WHERE sharer <> '' OR extra_sharers <> '[]'").all<{ course_id: string; sharer: string; extra_sharers: string }>();
  const out = new Map<string, { name: string; courses: Set<string>; lessons: number }>();
  for (const r of results) {
    for (const n of [r.sharer, ...parseExtraSharers(r.extra_sharers).map((x) => x.name)]) {
      const name = n.trim();
      if (!name) continue;
      const k = nameKey(name);
      const e = out.get(k) ?? { name, courses: new Set<string>(), lessons: 0 };
      e.courses.add(r.course_id);
      e.lessons++;
      out.set(k, e);
    }
  }
  return out;
}

/**
 * 會員自己填的「上手白金」「上手鑽石」名字（杜杜龍 2026-12-12：也要列入「分享者與會員綁定」的自動比對）。
 * 來源＝用過行動大學的會員（member_profiles，最近 2000 位）在會員中心填的上手欄位（members/lookup，只放記憶體、不存資料庫）。
 * 一格可能寫了夫妻兩人或名字後面接獎銜（例：「王儷凱皇冠大使」），所以先依「、，,/&＋與 空白」拆開，再去掉結尾的獎銜名稱與「老師」。
 * 回傳：名字鍵 → { 顯示名, 幾位會員填他當上手白金／上手鑽石 }。讀不到中央就是空的（綁定頁照常顯示分享者）。
 */
export async function uplineNameIndex(env: Env, db: D1Database): Promise<Map<string, { name: string; plat: number; diam: number }>> {
  const out = new Map<string, { name: string; plat: number; diam: number }>();
  const [subs, rk] = await Promise.all([
    db.prepare("SELECT sub FROM member_profiles ORDER BY updated_at DESC LIMIT 2000").all<{ sub: string }>(),
    db.prepare("SELECT name FROM ranks").all<{ name: string }>().catch(() => ({ results: [] as { name: string }[] })),
  ]);
  if (!subs.results.length) return out;
  const ups = await lookupUplines(env.CENTRAL_SERVICE_SECRET, subs.results.map((r) => r.sub)).catch(() => undefined);
  if (!ups) return out;
  const suffixes = [...new Set([...rk.results.map((r) => r.name.trim()), "老師", "大使", "皇冠", "鑽石", "白金"].filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const u of ups.values()) {
    for (const [raw, kind] of [[u.platinum, "plat"], [u.diamond, "diam"]] as const) {
      for (const name of splitUplineNames(raw ?? "", suffixes)) {
        const k = nameKey(name);
        const e = out.get(k) ?? { name, plat: 0, diam: 0 };
        e[kind]++;
        out.set(k, e);
      }
    }
  }
  return out;
}
/** 一格上手欄位拆成名字（拆開、去掉結尾獎銜）；去掉後 2～5 個字才算名字。 */
export function splitUplineNames(raw: string, suffixes: string[]): string[] {
  const out: string[] = [];
  for (let part of raw.split(/[、，,/／&＆+＋與\s]+/)) {
    part = part.replace(/[()（）]/g, "").trim();
    if (suffixes.includes(part)) continue; // 單獨一段就是獎銜（例：「陳泰榮 執行專才鑽石」的後半）
    for (let changed = true; changed; ) {
      changed = false;
      for (const sf of suffixes) {
        if (part.length > sf.length && part.endsWith(sf)) {
          part = part.slice(0, -sf.length).trim();
          changed = true;
        }
      }
    }
    const n = [...part].length;
    if (n >= 2 && n <= 5 && !out.includes(part)) out.push(part);
  }
  return out;
}

/** 這位會員「本人分享過」的課程編號（沒有綁定任何名字就是空的，只多一次很快的查詢）。 */
export async function sharerCourseIds(db: D1Database, sub: string): Promise<Set<string>> {
  // 創辦人（core/founder.ts）：所有課程都比照「本人分享過的課」＝免報名、不受瀏覽範圍與獎銜限制直接看（杜杜龍 2026-12-12）。
  if (await isFounder(db, sub)) return new Set((await db.prepare("SELECT id FROM courses").all<{ id: string }>()).results.map((r) => r.id));
  const { results } = await db.prepare("SELECT name_key FROM sharer_links WHERE member_sub = ?").bind(sub).all<{ name_key: string }>();
  if (!results.length) return new Set();
  const keys = new Set(results.map((r) => r.name_key));
  const idx = await sharerIndex(db);
  const out = new Set<string>();
  for (const k of keys) for (const id of idx.get(k)?.courses ?? []) out.add(id);
  return out;
}

/**
 * 分享者姓名打字建議（關聯詞）：用過的分享者（第 1 位與「其他分享者」）、主講人，加上已綁定會員的分享者名字（去重）。
 * 已綁定的排最前面、其餘用得多的在前（杜杜龍 2026-12-05 回報：已綁定的人打字時不會出現關聯詞——原本漏了其他分享者、主題教材與只有綁定紀錄的名字）。
 */
export async function sharerNameHints(db: D1Database, env: Env, q: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT name, SUM(n) AS n, MAX(b) AS b FROM (
         SELECT trim(sharer) AS name, 1 AS n, 0 AS b FROM lessons WHERE kind <> 'section' AND sharer <> ''
         UNION ALL SELECT trim(json_extract(j.value, '$.name')), 1, 0 FROM lessons, json_each(CASE WHEN json_valid(lessons.extra_sharers) THEN lessons.extra_sharers ELSE '[]' END) j WHERE lessons.extra_sharers NOT IN ('', '[]')
         UNION ALL SELECT trim(sharer_name), 0, 1 FROM sharer_links
       ) WHERE name IS NOT NULL AND name <> '' AND instr(lower(replace(name, ' ', '')), ?) > 0 GROUP BY name ORDER BY b DESC, n DESC, name LIMIT 20`,
    )
    .bind(q.replace(/\s+/g, "").toLowerCase()) // 英文不分大小寫、不管空白（杜杜龍 2026-12-13：打 renee 要找到「謝婉如Renee」）
    .all<{ name: string }>();
  const out = results.map((r) => r.name);
  // 同音字／錯字（杜杜龍 2026-12-15 方案 A，取代 2026-12-10 的「讀音差一個音節」）：讀音全同、或 3 個字以上只錯 1 個字，排在文字符合的後面。
  // 比對名字與人名簿本名；讀音相近但不相關的名字不列（2026-12-13：打「陳怡傑」不可跳出陳宜觀、曾采婕）。
  if (out.length < 20) {
    const { nameRelated } = await import("../phonetic-search.ts");
    for (const n of await soundNames(db, env)) {
      if (out.length >= 20) break;
      if (!out.includes(n.name) && n.alts.some((a) => nameRelated(q, a))) out.push(n.name);
    }
  }
  // 特殊關聯詞（設定 › 人名關聯規則，杜杜龍 2026-12-15）：同一組的其他名字排最前面。
  const { aliasHints } = await import("./name-aliases.ts");
  const al = await aliasHints(db, q).catch(() => [] as string[]);
  return al.length ? [...new Set([...al, ...out])].slice(0, 20) : out;
}

/** 所有上台者名字與讀音（含非會員的真實姓名：人名簿的本名，串接指令 2026-12-11.7），記憶體快取 5 分鐘；用得多、已綁定的排前面。 */
let soundCache: { at: number; rows: { name: string; alts: string[] }[] } | null = null;
/** 人名簿或上台者名字改了：下次讀音搜尋重新整理。 */
export function soundCacheReset(): void {
  soundCache = null;
}
async function soundNames(db: D1Database, env: Env): Promise<{ name: string; alts: string[] }[]> {
  if (soundCache && Date.now() - soundCache.at < 300_000) return soundCache.rows;
  const [{ results }, people, local] = await Promise.all([
    db
      .prepare(
        `SELECT name, SUM(n) AS n, MAX(b) AS b FROM (
           SELECT trim(sharer) AS name, 1 AS n, 0 AS b FROM lessons WHERE kind <> 'section' AND sharer <> ''
           UNION ALL SELECT trim(json_extract(j.value, '$.name')), 1, 0 FROM lessons, json_each(CASE WHEN json_valid(lessons.extra_sharers) THEN lessons.extra_sharers ELSE '[]' END) j WHERE lessons.extra_sharers NOT IN ('', '[]')
           UNION ALL SELECT trim(sharer_name), 0, 1 FROM sharer_links
         ) WHERE name IS NOT NULL AND name <> '' GROUP BY name ORDER BY b DESC, n DESC, name LIMIT 3000`,
      )
      .all<{ name: string }>(),
    allPeople(env.CENTRAL_SERVICE_SECRET).catch(() => undefined),
    localSharerDefaults(db),
  ]);
  // 名字（正式名字或其他寫法）→ 本名：人名簿為準，過渡期人名簿沒有的才用本地舊資料。
  const legalOf = new Map<string, string>();
  for (const p of people ?? []) if (p.legal) for (const n of [p.displayName, ...p.aliases]) legalOf.set(personKey(n), p.legal);
  for (const [k, d] of local) if (d.legal.trim() && !legalOf.has(k)) legalOf.set(k, d.legal.trim());
  const rows = results.map((r) => ({ name: r.name, alts: [r.name, legalOf.get(personKey(r.name)) ?? legalOf.get(nameKey(r.name)) ?? ""].filter(Boolean) }));
  // 人名簿讀不到時只快取 1 分鐘，很快再試。
  soundCache = { at: people ? Date.now() : Date.now() - 240_000, rows };
  return rows;
}

/**
 * 點選上台者關連詞後自動帶入獎銜、職稱（杜杜龍 2026-12-10）：先用行動大學自己最近一次填過的（第 1 位或其他分享者，活動日期新的優先），
 * 沒填過、但名字已綁定會員的，改用中央會員資料的獎銜與頭銜（只回傳給畫面，這裡不寫資料庫；要不要存由管理者按儲存決定）。
 * rank＝已填過的獎銜代碼；rankLabel＝中央的獎銜名稱（畫面用名稱對回下拉選項）。都沒有＝空字串。
 */
export async function sharerProfile(db: D1Database, env: Env, name: string): Promise<{ rank: string; rankLabel: string; title: string; /** 已綁定會員：職稱欄鎖住、title＝會員資料的全部職稱（杜杜龍 2026-12-10）。 */ linked: boolean; /** 真實姓名（人名簿；前台顯示它）。 */ shown: string; /** 他資料上目前最新的獎銜名稱（會員＝中央、非會員＝人名簿；杜杜龍 2026-12-13：教材獎銜和它不同時旁邊顯示）。 */ latestRank: string; /** 他資料上的全部職稱（「、」接起來；上台者框的職稱欄直接改它）。 */ profileTitle: string; /** 頭像：人物照，沒有才用會員大頭照。 */ avatar: string | null; /** 全部人物照（兩張以上輪播）。 */ avatars: string[] }> {
  const n = name.trim();
  if (!n) return { rank: "", rankLabel: "", title: "", linked: false, shown: "", latestRank: "", profileTitle: "", avatar: null, avatars: [] };
  const k = nameKey(n);
  const [member, photo, link] = await Promise.all([
    autoSharerInfo(db, env, [n], 1).catch(() => new Map<string, { rankName: string; title: string; linked?: boolean; legal?: string }>()).then((m) => m.get(k)),
    sharerPhotos(db, [k]).then((m) => m.get(k) ?? null).catch(() => null),
    db.prepare("SELECT member_sub FROM sharer_links WHERE name_key = ?").bind(k).first<{ member_sub: string }>().catch(() => null),
  ]);
  const linked = !!member?.linked;
  const memberAvatar = !photo && link?.member_sub ? await lookupAvatar(env.CENTRAL_SERVICE_SECRET, link.member_sub).catch(() => "") : "";
  const extra = { shown: (member as { legal?: string } | undefined)?.legal ?? "", latestRank: member?.rankName ?? "", profileTitle: member?.title ?? "", avatar: photo?.url ?? (memberAvatar || null), avatars: photo?.urls ?? (memberAvatar ? [memberAvatar] : []) };
  const used = await db
    .prepare(
      `SELECT rank, title FROM (
         SELECT sharer_rank AS rank, sharer_title AS title, event_date AS d, rowid AS r FROM lessons WHERE trim(sharer) = ?1 AND (sharer_rank <> '' OR sharer_title <> '')
         UNION ALL SELECT COALESCE(json_extract(j.value, '$.rank'), ''), COALESCE(json_extract(j.value, '$.title'), ''), lessons.event_date, lessons.rowid FROM lessons, json_each(CASE WHEN json_valid(lessons.extra_sharers) THEN lessons.extra_sharers ELSE '[]' END) j
           WHERE lessons.extra_sharers NOT IN ('', '[]') AND trim(json_extract(j.value, '$.name')) = ?1 AND (COALESCE(json_extract(j.value, '$.rank'), '') <> '' OR COALESCE(json_extract(j.value, '$.title'), '') <> '')
       ) ORDER BY COALESCE(d, '') DESC, r DESC LIMIT 1`,
    )
    .bind(n)
    .first<{ rank: string; title: string }>();
  if (linked) return { rank: used?.rank ?? "", rankLabel: member?.rankName ?? "", title: member?.title ?? "", linked, ...extra };
  if (used) return { rank: used.rank ?? "", rankLabel: "", title: used.title ?? "", linked, ...extra };
  return { rank: "", rankLabel: member?.rankName ?? "", title: member?.title ?? "", linked, ...extra };
}

/**
 * 已綁定會員的分享者，自動帶出中央會員資料的獎銜與頭銜（杜杜龍 2026-12-06）：教材沒有手動指定獎銜／職稱時，前台顯示用；
 * 有手動輸入的永遠以手動為主（同一個人不同年份的教材獎銜職稱可能不同）。Amway／會員資料只放記憶體短暫快取、不寫資料庫。
 * 回傳：名字鍵 → { 獎銜名稱, 頭銜 }（沒綁定、中央讀不到的名字不在裡面）。一次最多查 limit 位會員（預設 30；課程頁「人物」清單用 100）。
 */
export async function autoSharerInfo(db: D1Database, env: Env, names: string[], limit = 30): Promise<Map<string, { rankName: string; title: string; /** 已綁定會員（職稱一律以會員資料為準，杜杜龍 2026-12-10）。 */ linked?: boolean; /** 非會員上台者在預設基本資料填的真實姓名：教材上顯示它（杜杜龍 2026-12-10）。 */ legal?: string }>> {
  const out = new Map<string, { rankName: string; title: string; linked?: boolean; legal?: string }>();
  const keys = [...new Set(names.map((n) => nameKey(n.trim())).filter(Boolean))];
  if (!keys.length) return out;
  // 綁定表很小：整張讀出來再比對（D1 一次最多 100 個參數，名字多時不能用 IN）。
  const want = new Set(keys);
  const results = (await db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>()).results.filter((r) => want.has(r.name_key));
  // 沒綁定會員的上台者：用超級管理員填的預設基本資料（杜杜龍 2026-12-10，sharer_defaults）。
  const linked = new Set(results.map((r) => r.name_key));
  const unlinked = keys.filter((k) => !linked.has(k));
  if (unlinked.length) {
    const nameOf = new Map(names.map((n) => [nameKey(n.trim()), n.trim()] as const));
    const defs = await sharerDefaultsOf(db, env, unlinked.map((k) => nameOf.get(k) ?? k));
    if (defs.size) {
      const rankMap = await ranks(db);
      for (const [k, d] of defs) {
        const rankName = d.nonAmway || d.rank === "none" ? "" : d.rankLabel || (rankMap.get(d.rank)?.name ?? "");
        const title = d.title.split(/[,，、]+/).map((t) => t.trim()).filter(Boolean).join("、");
        const legal = d.legal.trim();
        if (rankName || title || legal) out.set(k, { rankName, title, ...(legal ? { legal } : {}) });
      }
    }
  }
  const subs = [...new Set(results.map((r) => r.member_sub))].slice(0, limit);
  if (!subs.length) return out;
  const info = new Map<string, { rankName: string; title: string }>();
  await prefetchMemberFields(env.CENTRAL_SERVICE_SECRET, subs, ["rank", "job_title"]).catch(() => undefined); // 一次整批查（2026-12-09.5），下面就直接用快取
  await Promise.all(
    subs.map(async (sub) => {
      const [rank, title] = await Promise.all([lookupSharerRank(env.CENTRAL_SERVICE_SECRET, sub).catch(() => null), lookupSharerTitles(env.CENTRAL_SERVICE_SECRET, sub).catch(() => "")]);
      info.set(sub, { rankName: rank?.rankLabel ?? "", title });
    }),
  );
  for (const r of results) {
    const v = info.get(r.member_sub);
    if (v) out.set(r.name_key, { ...v, linked: true });
  }
  return out;
}


/**
 * 分享者的人物封面照（杜杜龍 2026-12-07）：「分享者與會員綁定」設定的正式人物照（sharer_photos）＋這位分享者音檔教材上傳的封面（未封存的課程）。
 * 以名字鍵比對（「余 鴻」＝「余鴻」）。
 * **每次讀取都從照片池隨機挑一張**（杜杜龍 2026-12-07）：池＝正式人物照＋所有音檔上傳的封面；urls＝整個池，items＝正式人物照（設定頁管理用）。
 * keys 給了就只回這些人；不給＝全部。沒有照片的人不在結果裡（畫面再退回會員頭像或預設圖示）。
 */
export async function sharerPhotos(db: D1Database, keys?: string[]): Promise<Map<string, SharerPhoto>> {
  const want = keys ? new Set(keys) : null;
  const [own, audio] = await db.batch([
    db.prepare("SELECT id, name_key, photo_key, photo_crop, cover_key, art_version FROM sharer_photos WHERE cover_key IS NOT NULL ORDER BY updated_at, id"),
    db.prepare("SELECT l.sharer, l.cover_key, l.photo_key, l.photo_crop, l.art_version FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.media_type = 'audio' AND l.cover_key IS NOT NULL AND l.sharer <> '' AND c.status <> 'archived' ORDER BY l.art_version DESC, l.rowid DESC"),
  ]);
  const items = new Map<string, SharerPhotoItem[]>();
  for (const r of own!.results as { id: string; name_key: string; photo_key: string | null; photo_crop: string | null; cover_key: string; art_version: number }[]) {
    if (want && !want.has(r.name_key)) continue;
    const list = items.get(r.name_key) ?? [];
    list.push({ id: r.id, url: pubUrl(r.cover_key, r.art_version), photoUrl: r.photo_key ? pubUrl(r.photo_key, r.art_version) : null, photoCrop: r.photo_key ? parseCrop(r.photo_crop) : null, official: true });
    items.set(r.name_key, list);
  }
  // 照片池（每次隨機挑一張，杜杜龍 2026-12-07）：設定頁的人物照＋這位分享者所有音檔上傳的封面（同一張只算一次）。
  const pool = new Map<string, { item: SharerPhotoItem; key: string }[]>();
  const add = (k: string, key: string, item: SharerPhotoItem) => {
    const list = pool.get(k) ?? [];
    if (!list.some((x) => x.key === key)) list.push({ item, key });
    pool.set(k, list);
  };
  for (const [k, list] of items) for (const it of list) add(k, it.url, it);
  for (const r of audio!.results as { sharer: string; cover_key: string; photo_key: string | null; photo_crop: string | null; art_version: number }[]) {
    const k = nameKey(r.sharer.trim());
    if (want && !want.has(k)) continue;
    const url = pubUrl(r.cover_key, r.art_version);
    add(k, `k:${r.cover_key}`, { id: null, url, photoUrl: r.photo_key ? pubUrl(r.photo_key, r.art_version) : null, photoCrop: r.photo_key ? parseCrop(r.photo_crop) : null, official: false });
  }
  const out = new Map<string, SharerPhoto>();
  for (const [k, list] of pool) out.set(k, { ...list[Math.floor(Math.random() * list.length)]!.item, urls: list.map((x) => x.item.url), items: items.get(k) ?? [] });
  return out;
}

/**
 * 相簿「人物封面照」（杜杜龍 2026-12-07）：每位分享者一個資料夾，放**上傳時的原始照片**（原始解析度）——
 * 正式人物照的原始檔＋音檔教材的原始人物照（同一張檔案只列一次）。裁切後給清單顯示用的大頭照不放進相簿（杜杜龍同日指示）；沒有原始檔的舊封面也不列。
 * 回傳：名字鍵 → { 顯示名, 照片（新的在前） }。
 */
export async function personAlbum(db: D1Database): Promise<Map<string, { name: string; photos: { id: string; key: string; v: number; at: string | null }[] }>> {
  const [own, audio] = await db.batch([
    db.prepare("SELECT id, name_key, sharer_name, photo_key, art_version, updated_at FROM sharer_photos WHERE photo_key IS NOT NULL AND cover_key IS NOT NULL ORDER BY updated_at DESC"),
    db.prepare("SELECT l.id, l.sharer, l.photo_key, l.art_version, COALESCE(l.event_date, c.event_start) AS at FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.media_type = 'audio' AND l.photo_key IS NOT NULL AND l.sharer <> '' AND c.status <> 'archived' ORDER BY l.art_version DESC, l.rowid DESC"),
  ]);
  const out = new Map<string, { name: string; photos: { id: string; key: string; v: number; at: string | null }[] }>();
  const add = (k: string, name: string, p: { id: string; key: string; v: number; at: string | null }) => {
    const e = out.get(k) ?? { name, photos: [] };
    if (!e.photos.some((x) => x.key === p.key)) e.photos.push(p);
    out.set(k, e);
  };
  for (const r of own!.results as { id: string; name_key: string; sharer_name: string; photo_key: string; art_version: number; updated_at: string }[]) add(r.name_key, r.sharer_name, { id: `person-${r.id}`, key: r.photo_key, v: r.art_version, at: r.updated_at });
  for (const r of audio!.results as { id: string; sharer: string; photo_key: string; art_version: number; at: string | null }[]) add(nameKey(r.sharer.trim()), r.sharer.trim(), { id: `lesson-${r.id}`, key: r.photo_key, v: r.art_version, at: r.at });
  return out;
}

/**
 * 上台者是不是寰宇（串接指令 2026-12-16.4 三、29，杜杜龍 2026-12-16 定案：只看系統一條，規則只在中央，行動大學不另寫判斷）。
 * 相簿「人物封面照」與課程頁「人物」清單共用這一份：只有中央回 true 的才顯示，其餘（false、沒有資料）一律不顯示。
 * - 綁定會員的上台者：member_hglobal（中央 members/lookup 的 hglobal，長期存、事件與每天凌晨重查）。
 * - 沒綁定、在中央人名簿裡的人（名字、真實姓名或其他寫法比對）：/v1/people 回的 hglobal。
 * - 完全不在人名簿的名字：沒有系統資料，一律當作非寰宇（要先搬進人名簿並填系統，見 people-import-rest.ts）。
 * 中央人名簿讀不到時丟出錯誤（不可以把大家都當成非寰宇）；呼叫端保留上一次的結果。
 */
export async function hglobalPeople(db: D1Database, env: Env, keys: Iterable<string>): Promise<Set<string>> {
  const want = new Set(keys);
  const out = new Set<string>();
  if (!want.size) return out;
  const links = (await db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>()).results.filter((r) => want.has(r.name_key));
  const linked = new Map(links.map((r) => [r.name_key, r.member_sub] as const));
  const hg = await hglobalOf(db, env, [...new Set(linked.values())]);
  for (const [k, sub] of linked) if (hg.get(sub) === true) out.add(k);
  if ([...want].every((k) => linked.has(k))) return out;
  const people = await allPeople(env.CENTRAL_SERVICE_SECRET);
  if (!people) throw new Error("讀不到會員中心的人名簿");
  const byName = new Map<string, boolean>();
  for (const p of people) for (const n of [p.displayName, p.legal, ...p.aliases]) if (n?.trim() && !byName.has(nameKey(n.trim()))) byName.set(nameKey(n.trim()), p.hglobal === true);
  for (const k of want) if (!linked.has(k) && byName.get(k) === true) out.add(k);
  return out;
}

/** 相簿「人物封面照」的非寰宇名單（＝不在 hglobalPeople 裡的人，名字鍵）。 */
export async function nonHglobalPeople(db: D1Database, env: Env, people: Map<string, { name: string }>): Promise<Set<string>> {
  const yes = await hglobalPeople(db, env, people.keys());
  return new Set([...people.keys()].filter((k) => !yes.has(k)));
}

/**
 * 人物照（裁切後的網址）→ 相簿「人物封面照」裡那張原始照片的編號（杜杜龍 2026-12-13：一般會員點「認識他」頁首的頭像，
 * 直接到相簿打開那張的原始大圖）。編號和 personAlbum 一致：person-<sharer_photos.id>、lesson-<教材 id>；沒有原始照片的不列。
 */
export async function personPhotoAlbumIds(db: D1Database, keys: Set<string>): Promise<Record<string, string>> {
  const [own, audio] = await db.batch([
    db.prepare("SELECT id, name_key, cover_key, art_version FROM sharer_photos WHERE photo_key IS NOT NULL AND cover_key IS NOT NULL"),
    db.prepare("SELECT l.id, l.sharer, l.cover_key, l.art_version FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.media_type = 'audio' AND l.photo_key IS NOT NULL AND l.cover_key IS NOT NULL AND l.sharer <> '' AND c.status <> 'archived'"),
  ]);
  const out: Record<string, string> = {};
  for (const r of own!.results as { id: string; name_key: string; cover_key: string; art_version: number }[]) if (keys.has(r.name_key)) out[pubUrl(r.cover_key, r.art_version)] = `person-${r.id}`;
  for (const r of audio!.results as { id: string; sharer: string; cover_key: string; art_version: number }[]) {
    const u = pubUrl(r.cover_key, r.art_version);
    if (keys.has(nameKey(r.sharer.trim())) && !out[u]) out[u] = `lesson-${r.id}`;
  }
  return out;
}

/**
 * 分享者的大頭照（杜杜龍 2026-12-09：播放清單的播放圖示改成分享者大頭照）：和「人物」清單同一個來源——
 * 人物照（照片池隨機一張，`sharerPhotos`）；沒有人物照、但已綁定會員的，用本站存過的會員頭像（不另外向會員中心查，維持速度）。
 * 回傳：名字鍵 → 圖片網址；沒有照片的人不在結果裡（畫面維持原本的播放三角形）。
 */
export type SharerFace = { url: string; /** 這個人全部的人物照（兩張以上前端自動輪播，和課程頁「人物」同一套 PersonAvatar，杜杜龍 2026-12-09）。 */ urls: string[] };
export async function sharerFaces(db: D1Database, names: string[]): Promise<Map<string, SharerFace>> {
  const keys = [...new Set(names.map((n) => nameKey(n.trim())).filter(Boolean))];
  const out = new Map<string, SharerFace>();
  if (!keys.length) return out;
  const ph = keys.map(() => "?").join(",");
  const [photos, avatars] = await Promise.all([
    sharerPhotos(db, keys),
    db.prepare(`SELECT s.name_key AS k, p.avatar AS avatar FROM sharer_links s JOIN member_profiles p ON p.sub = s.member_sub WHERE s.name_key IN (${ph}) AND p.avatar <> ''`).bind(...keys).all<{ k: string; avatar: string }>(),
  ]);
  for (const r of avatars.results) out.set(r.k, { url: r.avatar, urls: [r.avatar] });
  for (const [k, p] of photos) out.set(k, { url: p.url, urls: p.urls ?? [p.url] }); // 人物照優先（照片池全部給前端輪播）
  return out;
}

/**
 * 教材播放圖示的大頭照（杜杜龍 2026-12-09 最終版，取代「最高獎銜」與「手動勾選」）：
 * 只有一位分享者＝他全部的人物照輪播；多位分享者＝**依教材裡分享者名單的順序**，每人一張照片輪流顯示（沒有照片的人略過）。
 */
export function pickSharerFace(people: { name: string }[], faces: Map<string, SharerFace>): { sharerFace: string; sharerFaceUrls?: string[] } | undefined {
  const named = people.map((p) => (p.name ?? "").trim()).filter(Boolean);
  const found = named.map((n) => faces.get(nameKey(n))).filter((f): f is SharerFace => !!f);
  if (!found.length) return undefined;
  if (named.length === 1) return { sharerFace: found[0]!.url, ...(found[0]!.urls.length > 1 ? { sharerFaceUrls: found[0]!.urls } : {}) };
  const urls = [...new Set(found.map((f) => f.url))];
  return { sharerFace: urls[0]!, ...(urls.length > 1 ? { sharerFaceUrls: urls } : {}) };
}

/**
 * 迷你播放器小圓圖的大頭照（杜杜龍 2026-12-11）：多位分享者時，**所有分享者的全部人物照**依名單順序串起來輪播
 * （播放清單圖示仍是每人一張，`pickSharerFace`）。只有一位分享者、或串起來和每人一張一樣時不回傳（前端直接用 sharerFaceUrls）。
 */
export function allSharerFaces(people: { name: string }[], faces: Map<string, SharerFace>): { sharerAllFaces: string[] } | undefined {
  const named = people.map((p) => (p.name ?? "").trim()).filter(Boolean);
  if (named.length < 2) return undefined;
  const found = named.map((n) => faces.get(nameKey(n))).filter((f): f is SharerFace => !!f);
  const all = [...new Set(found.flatMap((f) => (f.urls.length ? f.urls : [f.url])))];
  const each = new Set(found.map((f) => f.url));
  return all.length > each.size ? { sharerAllFaces: all } : undefined;
}

/** 非會員上台者的預設基本資料（杜杜龍 2026-12-10，sharer_defaults）。欄位名稱和前端會員資料共用模組（MemberVals）一致。 */
export type SharerDefaults = { legal: string; title: string; rank: string; system: string; center: string; plat: string; diam: string; amg: string; join: string; nonAmway: boolean };
export const SHARER_DEFAULT_KEYS = ["legal", "title", "rank", "system", "center", "plat", "diam", "amg", "join"] as const;
export const emptySharerDefaults = (): SharerDefaults => ({ legal: "", title: "", rank: "", system: "", center: "", plat: "", diam: "", amg: "", join: "", nonAmway: false });
export function parseSharerDefaults(raw: string | null | undefined): SharerDefaults {
  const out = emptySharerDefaults();
  try {
    const j = JSON.parse(raw || "{}") as Record<string, unknown>;
    for (const k of SHARER_DEFAULT_KEYS) if (typeof j[k] === "string") out[k] = (j[k] as string).slice(0, 200);
    out.nonAmway = j.nonAmway === true;
  } catch {
    /* 壞掉的資料當作沒填 */
  }
  return out;
}
/** 非會員上台者的基本資料＋人名簿資訊（串接指令 2026-12-11.7）。personId＝人名簿編號（還沒在人名簿＝null，過渡期的本地舊資料）。 */
export type SharerPerson = SharerDefaults & { personId: string | null; displayName: string; aliases: string[]; rankLabel: string; /** 中央回答是不是寰宇（人名簿才有；串接指令 2026-12-16.1） */ hglobal?: boolean | null; /** 人名簿那筆已綁定成的會員 */ mergedInto?: string | null };

export function sharerPersonOf(p: Person): SharerPerson {
  return { legal: p.legal, title: p.title, rank: p.rank, system: p.system, center: p.center, plat: p.plat, diam: p.diam, amg: p.amg, join: p.join, nonAmway: p.nonAmway, personId: p.personId, displayName: p.displayName, aliases: p.aliases, rankLabel: p.rankLabel, hglobal: p.hglobal, mergedInto: p.mergedInto };
}

/** 本地舊的預設基本資料（搬家前的副本；搬家確認後會清空，之後這裡永遠是空的）。 */
async function localSharerDefaults(db: D1Database): Promise<Map<string, SharerDefaults>> {
  const rows = (await db.prepare("SELECT name_key, data FROM sharer_defaults").all<{ name_key: string; data: string }>().catch(() => ({ results: [] as { name_key: string; data: string }[] }))).results;
  return new Map(rows.map((r) => [r.name_key, parseSharerDefaults(r.data)]));
}

/**
 * 讀多位非會員上台者的基本資料（串接指令 2026-12-11.7：正本在中央「非會員人名簿」）。names＝上台者名字；回傳 nameKey → 資料。
 * 用 POST /v1/people/lookup 查（名字也比對其他寫法，快取最多 10 分鐘；fresh＝不用快取）。
 * 過渡期：人名簿還沒有這個人、也還沒搬過家（sharer_people 沒有對照）時，暫時用本地舊的 sharer_defaults。
 */
export async function sharerDefaultsOf(db: D1Database, env: Env, names: string[], fresh = false): Promise<Map<string, SharerPerson>> {
  const byKey = new Map<string, string>();
  for (const n of names) if (n.trim()) byKey.set(nameKey(n.trim()), n.trim());
  const out = new Map<string, SharerPerson>();
  if (!byKey.size) return out;
  const people = await lookupPeople(env.CENTRAL_SERVICE_SECRET, [...byKey.values()], fresh).catch(() => new Map<string, Person>());
  const missing: string[] = [];
  for (const [k, n] of byKey) {
    const p = people.get(personKey(n));
    if (p) out.set(k, sharerPersonOf(p));
    else missing.push(k);
  }
  if (missing.length) {
    const [local, moved] = await Promise.all([localSharerDefaults(db), db.prepare("SELECT name_key FROM sharer_people").all<{ name_key: string }>().then((r) => new Set(r.results.map((x) => x.name_key))).catch(() => new Set<string>())]);
    for (const k of missing) {
      const d = local.get(k);
      if (d && !moved.has(k)) out.set(k, { ...d, personId: null, displayName: byKey.get(k) ?? "", aliases: [], rankLabel: "" });
    }
  }
  return out;
}

/** 記下「上台者名字 → 人名簿編號」對照（本地只存這個，串接指令 2026-12-11.7）。 */
export function rememberPerson(db: D1Database, name: string, personId: string) {
  return db.prepare("INSERT INTO sharer_people (name_key, person_id, sharer_name) VALUES (?1, ?2, ?3) ON CONFLICT(name_key) DO UPDATE SET person_id = ?2, sharer_name = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(nameKey(name), personId, name.trim());
}

/**
 * 教材沒填獎銜時，自動寫入分享者「當下」的獎銜（杜杜龍 2026-12-11）：之後這位會員升階，這堂教材仍保留當時的獎銜，系統不會再自動改。
 * 第 1 位分享者與其他分享者都補；已經有填的一律不動；查不到（沒綁定、中央讀不到、非安麗）就維持空白。
 * ids 給了＝只補這幾堂（存檔時用）；不給＝全站補一次（一次性起點）。回傳實際改了幾堂。
 */
export async function fillLessonRanks(db: D1Database, env: Env, ids?: string[]): Promise<number> {
  const where = ids ? (ids.length ? `AND id IN (${ids.map(() => "?").join(",")})` : "AND 0") : "";
  const { results } = await db
    .prepare(`SELECT id, sharer, sharer_rank, extra_sharers FROM lessons WHERE kind <> 'section' AND ((trim(sharer) <> '' AND sharer_rank = '') OR extra_sharers LIKE '%"rank":""%') ${where}`)
    .bind(...(ids ?? []))
    .all<{ id: string; sharer: string; sharer_rank: string; extra_sharers: string }>();
  if (!results.length) return 0;
  const names = results.flatMap((r) => [r.sharer_rank ? "" : r.sharer, ...parseExtraSharers(r.extra_sharers).filter((x) => !x.rank).map((x) => x.name)]).filter((n) => n.trim());
  const [info, rankMap] = await Promise.all([autoSharerInfo(db, env, names, 100), ranks(db)]);
  // 中央給的是獎銜名稱：對回本站獎銜代碼（名稱重複的會帶「（代碼）」，先找完全相同的）。
  const codeOf = new Map<string, string>();
  for (const r of rankMap.values()) if (!codeOf.has(r.name)) codeOf.set(r.name, r.code);
  for (const r of rankMap.values()) { const base = r.name.replace(/（[^）]*）$/, ""); if (!codeOf.has(base)) codeOf.set(base, r.code); }
  // 已綁定會員：獎銜空白＝「跟著會員最新獎銜」（杜杜龍 2026-12-13 選 A），不再凍結成當下的獎銜；只補非會員的。
  const rankFor = (name: string) => { if (info.get(nameKey(name.trim()))?.linked) return ""; const label = info.get(nameKey(name.trim()))?.rankName ?? ""; return label ? (codeOf.get(label) ?? "") : ""; };
  const stmts: D1PreparedStatement[] = [];
  for (const r of results) {
    const main = !r.sharer_rank && r.sharer.trim() ? rankFor(r.sharer) : "";
    let extraChanged = false;
    const extra = parseExtraSharers(r.extra_sharers).map((x) => { if (x.rank) return x; const k = rankFor(x.name); if (!k) return x; extraChanged = true; return { ...x, rank: k }; });
    if (!main && !extraChanged) continue;
    stmts.push(db.prepare("UPDATE lessons SET sharer_rank = CASE WHEN sharer_rank = '' AND ?1 <> '' THEN ?1 ELSE sharer_rank END, extra_sharers = CASE WHEN ?2 THEN ?3 ELSE extra_sharers END WHERE id = ?4").bind(main, extraChanged ? 1 : 0, JSON.stringify(extra), r.id));
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length;
}

/** 一次性起點（杜杜龍 2026-12-11）：全站舊教材沒填獎銜的，寫入分享者「現在」的獎銜；做完記在 ui_settings，之後排程不再做。中央讀不到時不記完成，下次再試。 */
export async function fillLessonRanksOnce(env: Env): Promise<number> {
  const KEY = "once:lesson-rank-fill-2026-12-11";
  if (await env.DB.prepare("SELECT 1 AS ok FROM ui_settings WHERE key = ?").bind(KEY).first()) return 0;
  if (!env.CENTRAL_SERVICE_SECRET) return 0;
  const n = await fillLessonRanks(env.DB, env);
  await env.DB.prepare("INSERT OR IGNORE INTO ui_settings (key, value) VALUES (?, ?)").bind(KEY, JSON.stringify({ filled: n, at: new Date().toISOString() })).run();
  return n;
}

/**
 * 同一則教材裡的夫妻（杜杜龍 2026-12-13 選 B 款「合成同一行」）：每則教材給上台者名單（第 1 位＋其他上台者，可附真實姓名），
 * 用中央夫妻資料（resolveCouple，記憶體快取 10 分鐘）找出同時出現的兩位，回「教材索引 → 夫妻在名單裡的位置 [i, j]」。
 * 只查有 2 位以上上台者的教材；最多等 2.5 秒，查不到就不合併（照原本一人一行）。
 */
export async function lessonCouples(env: Env, lists: { name: string; shown?: string }[][]): Promise<Map<number, [number, number][]>> {
  const out = new Map<number, [number, number][]>();
  const norm = (x: string) => x.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const want = new Set<string>();
  for (const l of lists) if (l.filter((x) => x.name.trim()).length >= 2) for (const x of l) for (const n of [x.name, x.shown ?? ""]) if (n.trim()) want.add(n.trim());
  if (!want.size || !env.CENTRAL_SERVICE_SECRET) return out;
  const disp = new Map<string, string>();
  // 查過的名字放共用 KV 10 分鐘（中央允許的快取上限；空字串＝不是夫妻），各台伺服器共用，避免每次都問中央（每分鐘上限 120 次）。
  const kv = env.SHARED;
  const job = Promise.all([...want].slice(0, 120).map(async (n) => {
    const key = `couple:${norm(n)}`;
    const hit = await kv?.get(key).catch(() => null);
    if (hit != null) {
      if (hit) disp.set(norm(n), hit);
      return;
    }
    const d = await resolveCoupleKnown(env.CENTRAL_SERVICE_SECRET, n).catch(() => undefined);
    if (d === undefined) return; // 這次讀不到（逾時、429）：不記，下次再問
    if (d) disp.set(norm(n), d);
    await kv?.put(key, d ?? "", { expirationTtl: 600 }).catch(() => undefined); // 不是夫妻也記 10 分鐘；新綁的夫妻最晚 10 分鐘後出現
  }));
  await Promise.race([job, new Promise((r) => setTimeout(r, 2500))]);
  lists.forEach((l, li) => {
    if (l.filter((x) => x.name.trim()).length < 2) return;
    const keysOf = (x: { name: string; shown?: string }) => [x.name, x.shown ?? ""].map(norm).filter(Boolean);
    const used = new Set<number>();
    const pairs: [number, number][] = [];
    l.forEach((x, i) => {
      if (used.has(i)) return;
      const d = keysOf(x).map((k) => disp.get(k)).find(Boolean);
      if (!d) return;
      const halves = d.split("&").map(norm).filter(Boolean);
      if (halves.length !== 2) return;
      const mine = keysOf(x);
      const other = halves.find((h) => !mine.includes(h));
      if (!other) return;
      const j = l.findIndex((y, k) => k !== i && !used.has(k) && keysOf(y).includes(other));
      if (j < 0) return;
      used.add(i).add(j);
      pairs.push(i < j ? [i, j] : [j, i]);
    });
    if (pairs.length) out.set(li, pairs);
  });
  return out;
}

/**
 * 全站統一頭像（杜杜龍 2026-12-18 永久）：會員 → 他手動上傳的頭像庫（人物封面照，和課程「人物」同一份 sharerPhotos），
 * 以「分享者與會員綁定」（sharer_links）對到會員。沒有上傳過的會員不在結果裡（畫面就用註冊時的預設頭像）。
 * 整張對照表放記憶體 3 分鐘（照片池要掃音檔教材，不能每次都算）。
 */
let memberPhotoMemo: { at: number; map: Map<string, string[]> } | null = null;
export async function memberPhotoMap(db: D1Database): Promise<Map<string, string[]>> {
  if (memberPhotoMemo && Date.now() - memberPhotoMemo.at < 3 * 60_000) return memberPhotoMemo.map;
  const links = await db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>();
  const photos = await sharerPhotos(db, links.results.map((l) => l.name_key));
  const map = new Map<string, string[]>();
  for (const l of links.results) {
    const urls = photos.get(l.name_key)?.urls;
    if (!urls?.length || !l.member_sub) continue;
    map.set(l.member_sub, [...new Set([...(map.get(l.member_sub) ?? []), ...urls])]);
  }
  memberPhotoMemo = { at: Date.now(), map };
  return map;
}
export const memberPhotoReset = () => void (memberPhotoMemo = null);

/**
 * 確認某個會員編號真的是會員，回他的名字與頭像（杜杜龍 2026-12-18 回報：馬文修已綁定上台者，卻「找不到這位會員」不能加好友）。
 * 依序找：本站會員資料（登入過行動大學）→ 聊天名錄 → 上台者綁定（已綁定就一定是會員）→ 中央會員系統的本名。
 * 都找不到才回 null。凡是「按某人的加好友／訂閱」都用這一份，不可以只查本站會員資料表（還沒登入過的會員會被誤判）。
 */
export async function knownMember(db: D1Database, secret: string | undefined, sub: string, chat?: D1Database): Promise<{ name: string; avatar: string } | null> {
  if (!sub || sub.startsWith("@")) return null;
  const prof = await db.prepare("SELECT name, avatar FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string | null; avatar: string | null }>();
  if (prof) return { name: prof.name ?? "", avatar: prof.avatar ?? "" };
  const cp = chat ? await chat.prepare("SELECT name, avatar FROM chat_people WHERE sub = ?").bind(sub).first<{ name: string | null; avatar: string | null }>().catch(() => null) : null;
  if (cp) return { name: cp.name ?? "", avatar: cp.avatar ?? "" };
  const lk = await db.prepare("SELECT sharer_name FROM sharer_links WHERE member_sub = ? LIMIT 1").bind(sub).first<{ sharer_name: string }>();
  const legal = (await lookupLegalNames(secret, [sub]).catch(() => new Map<string, string>())).get(sub) ?? "";
  if (legal || lk) return { name: legal || lk!.sharer_name, avatar: (await lookupAvatar(secret, sub).catch(() => "")) || "" };
  return null;
}

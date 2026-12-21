/**
 * 同頻空間（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：只放「LINE 雲頻道」內容的動態牆與推薦演算法。
 *
 * 內容範圍：locker_items 裡不是檔案總管（FM_OWNER）的項目，而且
 *   ①看的人依 canSeeRow 看得到（訪客只看到「所有人」等級）；②所在資料夾走得進去（reachableFolderIds）；
 *   ③不是「聊天檔案」資料夾、不是還在等主人選「誰看得到」的。
 * 推薦演算法（每個人各算各的）：
 *   興趣分以「特徵」計：上傳者 o:、標籤 b:（file_brands）、類型 k:。按讚、加到我的清單、停留夠久加分，滑過、不感興趣扣分，
 *   每個訊號依發生時間做半衰期衰減。項目分數＝Σ特徵興趣×個人化比重＋新鮮度＋熱門度；再混入隨機探索、
 *   同一位上傳者連續不超過 K 則、最近看過的排到最後。所有權重存在 space_settings（後台「同頻空間演算法」）。
 */
import { FM_OWNER } from "../contract/files.ts";
import { cleanSpaceSettings, DEFAULT_SPACE_SETTINGS, lockerYoutubeId, youtubeThumbUrl, type SpaceCard, type SpaceFeed, type SpaceSettings } from "../contract.ts";
import { lookupJoinDate } from "../central-lookups.ts";
import { fail, type Ctx } from "./base.ts";
import type { D1Database } from "../d1.ts";
import { accessMany, canSeeRow, isChatFolder, ITEM_COLS, reachableFolderIds, toItem, type Access, type FolderRow, type ItemRow, type LockerRow } from "./locker.ts";

/** 算興趣時最多讀這個人最近多少筆行為紀錄。 */
const EVENT_MAX = 3000;
/** LINE 剛傳來、主人還沒選「誰看得到」的，等幾分鐘後照預設等級出現在動態牆。 */
const PENDING_GRACE_MIN = 30;
const DAY = 86400_000;

// ---------- 設定 ----------

let memo: { at: number; v: SpaceSettings } | null = null;
export async function loadSpaceSettings(db: D1Database): Promise<SpaceSettings> {
  if (memo && Date.now() - memo.at < 30_000) return memo.v;
  const r = await db.prepare("SELECT v FROM space_settings WHERE k = 'settings'").first<{ v: string }>().catch(() => null);
  let v = DEFAULT_SPACE_SETTINGS;
  try {
    if (r?.v) v = cleanSpaceSettings(JSON.parse(r.v));
  } catch {
    v = DEFAULT_SPACE_SETTINGS;
  }
  memo = { at: Date.now(), v };
  return v;
}
export async function saveSpaceSettings(db: D1Database, v: unknown): Promise<SpaceSettings> {
  const clean = cleanSpaceSettings(v);
  await db.prepare("INSERT INTO space_settings (k, v) VALUES ('settings', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(JSON.stringify(clean)).run();
  memo = null;
  return clean;
}

// ---------- 演算法（純函式，測試直接呼叫） ----------

/** 一個項目拿來算興趣的特徵：上傳者、標籤、類型。 */
export type SpaceFeat = { id: string; owner: string; kind: string; brands: string[]; createdAt: number; likes: number; views: number };
export const featuresOf = (it: SpaceFeat): string[] => [`o:${it.owner}`, `k:${it.kind}`, ...it.brands.filter(Boolean).map((b) => `b:${b}`)];
/** 一個訊號：某項目、某時間、加減多少（已乘上權重，還沒衰減）。 */
export type SpaceSignal = { id: string; at: number; w: number };

/** 把行為紀錄換成訊號（讚、收藏、停留、滑過、不感興趣）。 */
export function signalsFrom(s: SpaceSettings, rows: { likes: { id: string; at: number }[]; saves: { id: string; at: number }[]; hides: { id: string; at: number }[]; dwells: { id: string; at: number; sec: number }[]; opens: { id: string; at: number }[] }): SpaceSignal[] {
  const out: SpaceSignal[] = [];
  for (const x of rows.likes) out.push({ id: x.id, at: x.at, w: s.wLike });
  for (const x of rows.saves) out.push({ id: x.id, at: x.at, w: s.wSave });
  for (const x of rows.hides) out.push({ id: x.id, at: x.at, w: -s.wHide });
  for (const x of rows.opens) out.push({ id: x.id, at: x.at, w: s.wDwell }); // 打開來看＝很有興趣（滿分停留）
  for (const x of rows.dwells) {
    if (x.sec >= s.dwellSec) out.push({ id: x.id, at: x.at, w: s.wDwell * Math.min(x.sec / Math.max(1, s.fullSec), 1) });
    else if (x.sec < s.skipSec) out.push({ id: x.id, at: x.at, w: -s.wSkip });
  }
  return out;
}

/** 興趣表：每個特徵的分數（訊號依時間半衰期衰減後，加到那個項目的每一個特徵）。 */
export function interestOf(s: SpaceSettings, signals: SpaceSignal[], feats: Map<string, SpaceFeat>, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const sg of signals) {
    const it = feats.get(sg.id);
    if (!it) continue;
    const decay = Math.pow(0.5, Math.max(0, now - sg.at) / DAY / Math.max(0.1, s.halfLifeDays));
    for (const f of featuresOf(it)) out.set(f, (out.get(f) ?? 0) + sg.w * decay);
  }
  return out;
}

/** 一個項目的分數。 */
export function scoreOf(s: SpaceSettings, it: SpaceFeat, interest: Map<string, number>, now: number): number {
  let personal = 0;
  for (const f of featuresOf(it)) personal += interest.get(f) ?? 0;
  const fresh = Math.pow(0.5, Math.max(0, now - it.createdAt) / DAY / Math.max(0.1, s.freshHalfDays));
  return personal * s.wPersonal + fresh * s.wFresh + Math.log(1 + Math.max(0, it.likes) + Math.max(0, it.views)) * s.wPop;
}

/** 固定種子的亂數（同一個游標翻頁時排序不變）。 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 排出整份動態牆的順序：分數高的在前；探索比例的機率改挑隨機一則；同一位上傳者連續不超過 maxSameOwner 則；
 * 同一種類型連續不超過 maxSameKind 則（類型多樣性，杜杜龍 2026-12-21：不要一直都是照片）；全站數量越少的類型加越多分（wKindMix）；
 * hidden 的不出現；seen（最近看過）的排到最後面。
 */
export function rankFeed(s: SpaceSettings, items: SpaceFeat[], interest: Map<string, number>, o: { now: number; rand: () => number; hidden: Set<string>; seen: Set<string> }): string[] {
  const kindN = new Map<string, number>();
  for (const x of items) kindN.set(x.kind, (kindN.get(x.kind) ?? 0) + 1);
  const rare = (k: string) => Math.log(Math.max(1, items.length) / Math.max(1, kindN.get(k) ?? 1)) * s.wKindMix;
  const scored = items.filter((x) => !o.hidden.has(x.id)).map((x) => ({ x, sc: scoreOf(s, x, interest, o.now) + rare(x.kind) }));
  scored.sort((a, b) => b.sc - a.sc || b.x.createdAt - a.x.createdAt || (a.x.id < b.x.id ? -1 : 1));
  const order = (list: typeof scored): string[] => {
    const rest = [...list];
    const out: string[] = [];
    let lastOwner = "";
    let ownerRun = 0;
    let lastKind = "";
    let kindRun = 0;
    const ownerOk = (r: (typeof rest)[number]) => r.x.owner !== lastOwner || ownerRun < s.maxSameOwner;
    const kindOk = (r: (typeof rest)[number]) => r.x.kind !== lastKind || kindRun < s.maxSameKind;
    while (rest.length) {
      let i = 0;
      if (rest.length > 1 && o.rand() * 100 < s.explorePct) i = Math.floor(o.rand() * rest.length);
      // 同一人或同類型連續太多則：往後找第一則兩個條件都符合的；找不到就只顧同一人；再找不到只好照原順序。
      if (!ownerOk(rest[i]!) || !kindOk(rest[i]!)) {
        let j = rest.findIndex((r) => ownerOk(r) && kindOk(r));
        if (j < 0) j = rest.findIndex(ownerOk);
        if (j >= 0) i = j;
      }
      const [pick] = rest.splice(i, 1);
      ownerRun = pick!.x.owner === lastOwner ? ownerRun + 1 : 1;
      lastOwner = pick!.x.owner;
      kindRun = pick!.x.kind === lastKind ? kindRun + 1 : 1;
      lastKind = pick!.x.kind;
      out.push(pick!.x.id);
    }
    return out;
  };
  return [...order(scored.filter((r) => !o.seen.has(r.x.id))), ...order(scored.filter((r) => o.seen.has(r.x.id)))];
}

// ---------- 讀資料 ----------

type Cand = ItemRow & { views: number; likes_n: number };
const ts = (v: string | null | undefined): number => {
  const t = Date.parse(v && !v.includes("T") ? `${v.replace(" ", "T")}Z` : (v ?? ""));
  return Number.isFinite(t) ? t : 0;
};
const marks = (n: number) => Array.from({ length: n }, () => "?").join(",");
async function inChunks<T>(ids: string[], size: number, run: (ch: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) out.push(...(await run(ids.slice(i, i + size))));
  return out;
}

/** 看的人看得到的全部雲頻道內容（全站所有會員，不必訂閱；不設數量上限），連同各儲存櫃的權限。 */
export async function visibleSpaceItems(ctx: Ctx, onlyIds?: string[]): Promise<{ rows: Cand[]; lockers: Map<string, LockerRow> }> {
  const cols = `${ITEM_COLS}, COALESCE(views, 0) AS views, (SELECT COUNT(*) FROM locker_item_likes l WHERE l.item_id = locker_items.id) + COALESCE(guest_likes, 0) AS likes_n`;
  // 還在等主人選「誰看得到」的（LINE 剛傳來）：給主人 PENDING_GRACE_MIN 分鐘選，沒選就照預設等級（2026-12-21 起預設公開）出現。
  const pend = `(level_pending = 0 OR created_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${PENDING_GRACE_MIN} minutes'))`;
  const base = `owner_sub != ? AND ${pend} AND folder_id NOT LIKE 'chat-%' AND level != 'private'`;
  const mine = ctx.session?.sub ?? "";
  // 私密的只有主人自己看得到：先在 SQL 排掉別人的私密檔案，自己的另外帶進來。
  const where = mine ? `owner_sub != ? AND ${pend} AND folder_id NOT LIKE 'chat-%' AND (level != 'private' OR owner_sub = ?)` : base;
  const binds: string[] = mine ? [FM_OWNER, mine] : [FM_OWNER];
  const rows = onlyIds
    ? await inChunks(onlyIds, 80, async (ch) => (await ctx.db.prepare(`SELECT ${cols} FROM locker_items WHERE ${where} AND id IN (${marks(ch.length)})`).bind(...binds, ...ch).all<Cand>()).results)
    : (await ctx.db.prepare(`SELECT ${cols} FROM locker_items WHERE ${where} ORDER BY created_at DESC, id`).bind(...binds).all<Cand>()).results;
  const owners = [...new Set(rows.map((r) => r.owner_sub))];
  const lockerRows = await inChunks(owners, 80, async (ch) => (await ctx.db.prepare(`SELECT * FROM lockers WHERE owner_sub IN (${marks(ch.length)})`).bind(...ch).all<LockerRow>()).results);
  const lockers = new Map(lockerRows.map((r) => [r.owner_sub, r]));
  const access: Map<string, Access> = await accessMany(ctx, lockerRows);
  const folders = await inChunks(owners, 80, async (ch) => (await ctx.db.prepare(`SELECT id, owner_sub, parent_id, name, slug, level, level_rule FROM locker_folders WHERE owner_sub IN (${marks(ch.length)})`).bind(...ch).all<FolderRow>()).results);
  const byOwner = new Map<string, FolderRow[]>();
  for (const f of folders) byOwner.set(f.owner_sub, [...(byOwner.get(f.owner_sub) ?? []), f]);
  const reach = new Map<string, { all: Set<string>; ok: Set<string> }>();
  const out: Cand[] = [];
  for (const r of rows) {
    const a = access.get(r.owner_sub);
    if (!a?.view || !canSeeRow(a, r) || isChatFolder(r.folder_id)) continue;
    if (r.folder_id) {
      let rc = reach.get(r.owner_sub);
      if (!rc) {
        const fs = byOwner.get(r.owner_sub) ?? [];
        rc = { all: new Set(fs.map((f) => f.id)), ok: reachableFolderIds(fs, a) };
        reach.set(r.owner_sub, rc);
      }
      // 資料夾已經不在了的檔案算在最上層；資料夾在、但走不進去的不列。
      if (rc.all.has(r.folder_id) && !rc.ok.has(r.folder_id)) continue;
    }
    out.push(r);
  }
  return { rows: out, lockers };
}

/** 這一則看的人看得到嗎（按讚、收藏、不感興趣前檢查）。 */
export async function requireSpaceItem(ctx: Ctx, id: string): Promise<Cand> {
  const { rows } = await visibleSpaceItems(ctx, [id]);
  return rows[0] ?? fail(404, "not_found", "找不到這則內容，可能已經刪除或沒有權限");
}

/** 類型分組（演算法的 k: 特徵與類型多樣性用）：YouTube 連結算影片；簡報、文件、PDF 都算 file。 */
export const spaceKind = (r: ItemRow): string => (r.kind === "link" && lockerYoutubeId(r) ? "video" : r.kind);

/** 縮圖和單一檔案頁的預覽同一個來源：自己的縮圖（影片截圖、簡報第一頁封面、連結 og 圖）＞照片本身＞YouTube 縮圖＞連結附的縮圖。 */
export function spaceThumb(r: ItemRow, it: { thumbUrl: string | null; url: string }): string | null {
  if (it.thumbUrl) return it.thumbUrl;
  const yt = r.kind === "link" ? lockerYoutubeId(r) : null;
  if (yt) return youtubeThumbUrl(yt);
  if (r.kind === "image" && it.url) return it.url;
  return null;
}

/** 動態牆（只有一條，杜杜龍 2026-12-21 拿掉分類標籤）：cursor＝「種子.開始時間.位置」，同一輪往下捲排序不變、不重複，一路翻到全站內容都顯示完。 */
export async function spaceFeed(ctx: Ctx, cursor: string): Promise<SpaceFeed> {
  const s = await loadSpaceSettings(ctx.db);
  const me = ctx.session?.sub ?? "";
  const m = /^(\d{1,10})\.(\d{1,15})\.(\d{1,6})$/.exec(cursor);
  const seed = m ? Number(m[1]) : Math.floor(Math.random() * 2 ** 31);
  const now = m ? Number(m[2]) : Date.now();
  const offset = m ? Number(m[3]) : 0;
  const all = await visibleSpaceItems(ctx);
  // 這一輪開始以後才上傳的先不放進來（下拉重新整理才會看到），翻頁時順序才不會被插隊打亂。
  const rows = all.rows.filter((r) => ts(r.created_at) <= now);
  const lockers = all.lockers;
  const total = all.rows.length;
  const ids = rows.map((r) => r.id);
  const nowIso = new Date(now).toISOString();
  // 這個人的行為：讚、加到我的清單、不感興趣、停留（只讀這一輪開始以前的，翻頁時排序才不會變）。
  const [likes, saves, hides, events, brands] = await Promise.all([
    me ? ctx.db.prepare("SELECT item_id AS id, created_at AS at FROM locker_item_likes WHERE member_sub = ? AND created_at <= ? ORDER BY created_at DESC LIMIT 2000").bind(me, nowIso).all<{ id: string; at: string }>().then((r) => r.results) : [],
    me ? ctx.db.prepare("SELECT i.ref AS id, i.created_at AS at FROM my_list_items i JOIN my_lists l ON l.id = i.list_id WHERE l.owner_sub = ? AND i.kind = 'locker' AND i.created_at <= ? ORDER BY i.created_at DESC LIMIT 2000").bind(me, nowIso).all<{ id: string; at: string }>().then((r) => r.results).catch(() => [] as { id: string; at: string }[]) : [],
    me ? ctx.db.prepare("SELECT item_id AS id, at FROM space_hides WHERE sub = ?").bind(me).all<{ id: string; at: string }>().then((r) => r.results) : [],
    me ? ctx.db.prepare(`SELECT item_id AS id, kind, sec, at FROM space_events WHERE sub = ? AND at <= ? AND kind IN ('dwell', 'open', 'impression') ORDER BY at DESC LIMIT ${EVENT_MAX}`).bind(me, nowIso).all<{ id: string; kind: string; sec: number; at: string }>().then((r) => r.results) : [],
    inChunks(ids, 90, async (ch) => (await ctx.db.prepare(`SELECT item_id, brand_id FROM file_brands WHERE brand_id != '' AND item_id IN (${marks(ch.length)})`).bind(...ch).all<{ item_id: string; brand_id: string }>()).results).catch(() => [] as { item_id: string; brand_id: string }[]),
  ]);
  const brandOf = new Map<string, string[]>();
  for (const b of brands) brandOf.set(b.item_id, [...(brandOf.get(b.item_id) ?? []), b.brand_id]);
  const feats = new Map<string, SpaceFeat>(rows.map((r) => [r.id, { id: r.id, owner: r.owner_sub, kind: spaceKind(r), brands: brandOf.get(r.id) ?? [], createdAt: ts(r.created_at), likes: r.likes_n, views: r.views }]));
  const likedSet = new Set(likes.map((x) => x.id));
  const signals = signalsFrom(s, {
    likes: likes.map((x) => ({ id: x.id, at: ts(x.at) })),
    saves: saves.map((x) => ({ id: x.id, at: ts(x.at) })),
    hides: hides.map((x) => ({ id: x.id, at: ts(x.at) })),
    dwells: events.filter((e) => e.kind === "dwell").map((e) => ({ id: e.id, at: ts(e.at), sec: e.sec })),
    opens: events.filter((e) => e.kind === "open").map((e) => ({ id: e.id, at: ts(e.at) })),
  });
  const interest = interestOf(s, signals, feats, now);
  const seenAfter = now - s.seenHours * 3600_000;
  // 「看過」只算這一輪開始以前的，翻頁時才不會因為剛看過而改變順序。
  const seen = new Set(events.filter((e) => e.kind === "impression" && ts(e.at) >= seenAfter).map((e) => e.id));
  const order = rankFeed(s, rows.map((r) => feats.get(r.id)!), interest, { now, rand: seeded(seed), hidden: new Set(hides.filter((x) => ts(x.at) <= now).map((x) => x.id)), seen });
  const page = order.slice(offset, offset + s.pageSize);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pageRows = page.map((id) => byId.get(id)!).filter(Boolean);
  const subs = [...new Set(pageRows.map((r) => r.owner_sub))];
  const pageIds = pageRows.map((r) => r.id);
  const [profiles, cmts, joins] = await Promise.all([
    subs.length ? ctx.db.prepare(`SELECT sub, name, avatar FROM member_profiles WHERE sub IN (${marks(subs.length)})`).bind(...subs).all<{ sub: string; name: string; avatar: string }>().then((r) => r.results) : [],
    pageIds.length ? ctx.db.prepare(`SELECT item_id, COUNT(*) AS n FROM locker_comments WHERE item_id IN (${marks(pageIds.length)}) GROUP BY item_id`).bind(...pageIds).all<{ item_id: string; n: number }>().then((r) => r.results).catch(() => [] as { item_id: string; n: number }[]) : [],
    // 年資等級泡泡（和檔案頁分享者名片同一份）：中央查加入日期，有 10 分鐘記憶；查不到就不顯示。
    Promise.all(subs.map(async (x) => [x, await lookupJoinDate(ctx.env.CENTRAL_SERVICE_SECRET, x).catch(() => "")] as const)),
  ]);
  const prof = new Map(profiles.map((p) => [p.sub, p]));
  const cmtN = new Map(cmts.map((x) => [x.item_id, x.n]));
  const joinOf = new Map(joins);
  const items: SpaceCard[] = await Promise.all(
    pageRows.map(async (r) => {
      const it = await toItem(ctx.env, r);
      const p = prof.get(r.owner_sub);
      return {
        id: r.id,
        kind: r.kind,
        title: r.name,
        thumbUrl: spaceThumb(r, it),
        videoUrl: r.kind === "video" && it.url ? it.url : null,
        youtubeId: r.kind === "link" ? lockerYoutubeId(r) : null,
        durationSec: r.duration_sec || 0,
        width: r.width || 0,
        height: r.height || 0,
        ownerSub: r.owner_sub,
        ownerName: lockers.get(r.owner_sub)?.owner_name || p?.name || r.created_name || "會員",
        ownerAvatar: p?.avatar || null,
        ownerJoin: joinOf.get(r.owner_sub) || null,
        views: r.views,
        likes: r.likes_n,
        liked: likedSet.has(r.id),
        comments: cmtN.get(r.id) ?? 0,
        createdAt: r.created_at,
      };
    }),
  );
  const next = offset + s.pageSize;
  return { items, cursor: next < order.length ? `${seed}.${now}.${next}` : null, total };
}

/**
 * 短影音推薦：三種身分的設定與套用（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）。
 * 計算規則全部在 contract/reel-rec.ts（前後台共用）；這裡只負責讀寫、影片的標籤、把結果交給 core/reels.ts 的動態牆。
 */
import { cleanRec, DEFAULT_REC, planOf, recWhoOf, REC_WHO, type RecDoc, type RecVideo, type RecWho } from "../contract/reel-rec.ts";
import { UNCATEGORIZED } from "../contract.ts";
import type { D1Database } from "../d1.ts";
import type { Ctx } from "./base.ts";
import { refreshHglobal } from "./member-hglobal.ts";

const KEY = "reels-rec";
const PLAN_KEY = "reels-rec-plan";
let memo: { at: number; v: RecDoc } | null = null;

export async function loadRec(db: D1Database): Promise<RecDoc> {
  if (memo && Date.now() - memo.at < 20_000) return memo.v;
  const r = await db.prepare("SELECT v FROM space_settings WHERE k = ?").bind(KEY).first<{ v: string }>().catch(() => null);
  let v = DEFAULT_REC;
  try {
    if (r?.v) v = cleanRec(JSON.parse(r.v));
  } catch {
    v = DEFAULT_REC;
  }
  memo = { at: Date.now(), v };
  return v;
}
export const forgetRec = () => void (memo = null);

/** 存設定＋留一筆修改紀錄（第一次存之前，先補一筆「系統預設」，才回得去）。 */
export async function saveRec(db: D1Database, doc: RecDoc, by: { sub: string; name: string }, text: string): Promise<void> {
  const json = JSON.stringify(doc);
  const first = !(await db.prepare("SELECT 1 AS ok FROM reel_rec_log LIMIT 1").first());
  await db.batch([
    ...(first ? [db.prepare("INSERT INTO reel_rec_log (by_name, text, doc) VALUES ('系統', '系統預設', ?)").bind(JSON.stringify(await loadRec(db)))] : []),
    db.prepare("INSERT INTO space_settings (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(KEY, json),
    db.prepare("INSERT INTO reel_rec_log (by_sub, by_name, text, doc) VALUES (?, ?, ?, ?)").bind(by.sub, by.name.slice(0, 40), (text || "儲存設定").slice(0, 200), json),
    // 修改紀錄留最近 200 筆。
    db.prepare("DELETE FROM reel_rec_log WHERE id <= (SELECT MAX(id) FROM reel_rec_log) - 200"),
  ]);
  forgetRec();
}

const split = (s: string | null | undefined): string[] => String(s ?? "").split(/[、,，]/).map((x) => x.trim()).filter(Boolean);
/** 教材自己的品牌／分類（沒填就用課程的）、課程的系列，加上關鍵字。 */
export function tagsOf(l: { brand_id: string | null; brand_ids: string | null; categories: string | null }, c: { brandId?: string | null; brandIds?: string[]; category: string; series?: string | null }, kws: string[] = []): string[] {
  const own = split(l.brand_ids).length ? split(l.brand_ids) : l.brand_id ? [l.brand_id] : [];
  const brands = own.length ? own : c.brandIds?.length ? c.brandIds : c.brandId ? [c.brandId] : [];
  const cats = new Set([...split(l.categories), ...split(c.category)]);
  const ser = c.series?.trim() ?? "";
  return [...new Set(brands)].map((b) => `brand:${b}`).concat([...cats].map((x) => `cat:${x}`), ser && ser !== UNCATEGORIZED ? [`series:${ser}`] : [], kws.map((k) => `kw:${k}`));
}

/** 全部影片目前有效的關鍵字（去掉「不要」的、併進同義詞的主詞）。 */
export async function keywordMap(db: D1Database): Promise<Map<string, string[]>> {
  const { results } = await db
    .prepare("SELECT DISTINCT k.lesson_id AS id, COALESCE(w.into_word, k.word) AS w FROM lesson_keywords k LEFT JOIN kw_words w ON w.word = k.word LEFT JOIN kw_words m ON m.word = w.into_word WHERE COALESCE(w.status, 'new') <> 'off' AND COALESCE(m.status, 'on') <> 'off'")
    .all<{ id: string; w: string }>()
    .catch(() => ({ results: [] as { id: string; w: string }[] }));
  const out = new Map<string, string[]>();
  for (const r of results) out.set(r.id, [...(out.get(r.id) ?? []), r.w]);
  return out;
}
export const usesKeywords = (d: RecDoc): boolean => d.groups.some((g) => g.tags.some((t) => t.startsWith("kw:")));

/** 看的人是哪一種身分。登入了但還沒查過的，先當非安麗會員，背景向會員中心查一次。 */
export async function viewerWho(ctx: Ctx): Promise<RecWho> {
  const sub = ctx.session?.sub;
  if (!sub) return "non";
  const r = await ctx.db.prepare("SELECT identity FROM member_hglobal WHERE member_sub = ?").bind(sub).first<{ identity: string | null }>().catch(() => null);
  if (!r) {
    const p = refreshHglobal(ctx.db, ctx.env, [sub]).catch(() => 0);
    if (ctx.defer) ctx.defer(p);
  }
  return recWhoOf(r?.identity);
}

type Plan = { sig: string; at: number; t: Record<RecWho, Record<string, number>> };
let planMemo: Plan | null = null;
const hash = (s: string): string => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};
const FRESH_MS = 6 * 3600_000;
const readPlan = async (db: D1Database): Promise<Plan | null> => {
  const r = await db.prepare("SELECT v FROM space_settings WHERE k = ?").bind(PLAN_KEY).first<{ v: string }>().catch(() => null);
  try {
    return r?.v ? (JSON.parse(r.v) as Plan) : null;
  } catch {
    return null; // 重算
  }
};
/** 這一個請求先讀好的分配表（只在同一個請求裡共用；Cloudflare 不准跨請求等同一個查詢）。 */
const planOfReq = new WeakMap<Ctx, Promise<Plan | null>>();
/** 和其他查詢同時先讀分配表（杜杜龍 2026-12-23：短影音第一次進入少排隊一趟）；這台伺服器已經記得就不用讀。 */
export const primePlan = (ctx: Ctx): void => void (planMemo || planOfReq.set(ctx, readPlan(ctx.db)));
/** 每一色在這種身分要佔幾支（算一次存起來，打開短影音不用重算；設定改了或超過 6 小時才重算）。 */
export async function recTargets(ctx: Ctx, doc: RecDoc, who: RecWho, videos: () => RecVideo[]): Promise<Record<string, number>> {
  const sig = hash(JSON.stringify(doc));
  const calc = (): Plan => {
    const v = videos();
    return { sig, at: Date.now(), t: Object.fromEntries(REC_WHO.map((w) => [w.key, Object.fromEntries(planOf(doc, w.key, v).rows.map((r) => [r.group.id, r.n]))])) as Plan["t"] };
  };
  const store = async (p: Plan) => void (await ctx.db.prepare("INSERT INTO space_settings (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(PLAN_KEY, JSON.stringify(p)).run().catch(() => undefined));
  let p = planMemo?.sig === sig ? planMemo : null;
  if (!p) {
    const got = await (planOfReq.get(ctx) ?? readPlan(ctx.db));
    if (got?.sig === sig) p = got;
  }
  if (!p || Date.now() - p.at > FRESH_MS) {
    p = calc();
    const w = store(p);
    if (ctx.defer) ctx.defer(w);
    else await w;
  }
  planMemo = p;
  return p.t[who];
}
export const forgetPlan = () => void (planMemo = null);

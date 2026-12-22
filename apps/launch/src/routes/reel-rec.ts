/**
 * 短影音推薦後台與成效的網址（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）。
 * - GET /admin/reels-rec：設定、影片（標籤、平常幾支）、全部標籤、修改紀錄、各身分人數、關鍵字進度。
 * - PUT /admin/reels-rec { doc }：儲存（留修改紀錄）。POST /admin/reels-rec/restore { id }：還原到某一次。
 * - POST /admin/reels-rec/try { doc, who, seed }：試滑 100 支（可以是還沒存的草稿）。
 * - GET／PUT /admin/reels-rec/video/影片：單支標籤（PUT { add | remove | locked }）；POST …/redo：請 AI 重抓。
 * - GET／PUT /admin/reels-kw：關鍵字字典（PUT { act: on|off|into|split|all-on, word, to }）；POST /admin/reels-kw/run：做一輪（頁面開著時一直呼叫）。
 * - GET /admin/reels-stats?days=7|30|90|0：成效；POST /admin/reels-stats/tip { key, yes }：建議「先不要／好，改」；POST /admin/reels-stats/weight { id, w }：這支少出現、不要出現。
 */
import type { Handler } from "../api-core.ts";
import { cleanRec, planOf, recDiff, REC_WHO, setWant, tipOf, type RecDoc, type RecWho, type ReelStats, type StatPeriod } from "../contract.ts";
import { audit, fail, readJson, requireMember, type Ctx } from "../core/base.ts";
import { forgetPlan, loadRec, saveRec } from "../core/reel-rec.ts";
import { kwBook, kwDecide, kwEditLesson, kwRedo, runKeywords } from "../core/reel-keywords.ts";
import { loadStats, skipTip } from "../core/reel-stats.ts";
import { loadStudio, loadWorld, recLog, renameKwInDoc, tryFeed, videoDetail } from "../core/reel-studio.ts";

function admin(ctx: Ctx) {
  const s = requireMember(ctx);
  if (!s.roles.includes("super_admin") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員可以使用");
  return s;
}
const whoOf = (v: unknown): RecWho => REC_WHO.find((w) => w.key === v)?.key ?? "non";
const ID = "([\\w-]{1,60})";

async function save(ctx: Ctx, doc: RecDoc, note: string) {
  const s = admin(ctx);
  await saveRec(ctx.db, doc, s, note);
  await audit(ctx.db, s.sub, "reels.rec", "setting", "reels", note.slice(0, 300)).run();
}
async function stats(ctx: Ctx, days: StatPeriod): Promise<ReelStats> {
  const [w, doc, st] = await Promise.all([loadWorld(ctx), loadRec(ctx.db), loadStats(ctx.db, days)]);
  return { ...st, videos: w.videos, doc, brands: Object.fromEntries(w.tags.filter((t) => t.key.startsWith("brand:")).map((t) => [t.key, t.label])) };
}

export const reelRecRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/admin\/reels-rec$/, async (ctx) => (admin(ctx), loadStudio(ctx))],
  [
    "PUT",
    /^\/admin\/reels-rec$/,
    async (ctx) => {
      admin(ctx);
      const b = await readJson<{ doc?: unknown }>(ctx.req);
      if (!b.doc || typeof b.doc !== "object" || !Array.isArray((b.doc as RecDoc).groups)) fail(400, "bad_request", "設定內容不正確");
      const doc = cleanRec(b.doc);
      const [old, w] = await Promise.all([loadRec(ctx.db), loadWorld(ctx)]);
      for (const { key, label } of REC_WHO) if (!planOf(doc, key, w.videos).rows.some((r) => r.n > 0)) fail(400, "empty_feed", `「${label}」的每一色都設成不出現，會沒有影片可以看，請至少留一色`);
      const note = recDiff(old, doc, w.videos);
      if (note) await save(ctx, doc, note);
      return { doc, log: await recLog(ctx) };
    },
  ],
  [
    "POST",
    /^\/admin\/reels-rec\/restore$/,
    async (ctx) => {
      admin(ctx);
      const { id } = await readJson<{ id?: unknown }>(ctx.req);
      const row = await ctx.db.prepare("SELECT doc, at FROM reel_rec_log WHERE id = ?").bind(Number(id) || 0).first<{ doc: string; at: string }>();
      const r = row ?? fail(404, "not_found", "找不到這一筆紀錄");
      const doc = cleanRec(JSON.parse(r.doc));
      const tw = new Date(Date.parse(r.at) + 8 * 3600_000).toISOString();
      await save(ctx, doc, `還原到 ${Number(tw.slice(5, 7))}/${Number(tw.slice(8, 10))} ${tw.slice(11, 16)} 的設定`);
      return { doc, log: await recLog(ctx) };
    },
  ],
  [
    "POST",
    /^\/admin\/reels-rec\/try$/,
    async (ctx) => {
      admin(ctx);
      const b = await readJson<{ doc?: unknown; who?: unknown; seed?: unknown }>(ctx.req);
      return tryFeed(ctx, b.doc, whoOf(b.who), Math.abs(Math.floor(Number(b.seed) || 1)) % 2 ** 31);
    },
  ],
  ["GET", new RegExp(`^/admin/reels-rec/video/${ID}$`), async (ctx, [id]) => (admin(ctx), videoDetail(ctx, id!))],
  [
    "PUT",
    new RegExp(`^/admin/reels-rec/video/${ID}$`),
    async (ctx, [id]) => {
      admin(ctx);
      const b = await readJson<{ add?: unknown; remove?: unknown; locked?: unknown }>(ctx.req);
      await videoDetail(ctx, id!); // 確認真的有這支影片
      await kwEditLesson(ctx.db, id!, b);
      forgetPlan();
      return videoDetail(ctx, id!);
    },
  ],
  [
    "POST",
    new RegExp(`^/admin/reels-rec/video/${ID}/redo$`),
    async (ctx, [id]) => {
      admin(ctx);
      await videoDetail(ctx, id!);
      await kwRedo(ctx.env, ctx.db, id!);
      return videoDetail(ctx, id!);
    },
  ],
  ["GET", /^\/admin\/reels-kw$/, async (ctx) => (admin(ctx), book(ctx))],
  [
    "PUT",
    /^\/admin\/reels-kw$/,
    async (ctx) => {
      admin(ctx);
      const b = await readJson<{ act?: unknown; word?: unknown; to?: unknown }>(ctx.req);
      const r = await kwDecide(ctx.db, b.act, b.word, b.to);
      const next = r.from && r.to ? renameKwInDoc(await loadRec(ctx.db), r.from, r.to) : null;
      if (next) await save(ctx, next, `關鍵字「${r.from}」併進「${r.to}」`);
      forgetPlan();
      return book(ctx);
    },
  ],
  ["POST", /^\/admin\/reels-kw\/run$/, async (ctx) => (admin(ctx), runKeywords(ctx.env, ctx.db, 1))], // 一次做一小批就回來，畫面上的進度才會一直動
  [
    "GET",
    /^\/admin\/reels-stats$/,
    async (ctx) => {
      admin(ctx);
      const d = Number(ctx.url.searchParams.get("days") ?? 7);
      return stats(ctx, d === 30 || d === 90 || d === 0 ? d : 7);
    },
  ],
  [
    "POST",
    /^\/admin\/reels-stats\/tip$/,
    async (ctx) => {
      admin(ctx);
      const b = await readJson<{ key?: unknown; yes?: unknown; days?: unknown }>(ctx.req);
      const key = typeof b.key === "string" && /^(non|con|biz):[\w-]{1,24}:(less|more)$/.test(b.key) ? b.key : fail(400, "bad_request", "找不到這個建議");
      const days = Number(b.days);
      const st = await stats(ctx, days === 30 || days === 90 || days === 0 ? days : 7);
      if (b.yes === true) {
        const [who, group] = key.split(":") as [RecWho, string];
        const tip = tipOf(st, [who]);
        if (!tip || tip.key !== key) return fail(409, "changed", "數字已經更新，請重新整理再看一次建議");
        const doc = setWant(st.doc, who, group, { n: tip.to });
        await save(ctx, doc, `照成效建議：${REC_WHO.find((w) => w.key === who)!.short}：${tip.name} ${tip.from} → ${tip.to}`);
      }
      await skipTip(ctx.db, key);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/reels-stats\/weight$/,
    async (ctx) => {
      const s = admin(ctx);
      const b = await readJson<{ id?: unknown; w?: unknown }>(ctx.req);
      const id = typeof b.id === "string" && /^[\w-]{1,60}$/.test(b.id) ? b.id : "";
      const w = Number(b.w);
      if (!id || ![0, 0.3, 1].includes(w)) fail(400, "bad_request", "請選少出現、不要出現或恢復");
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM lessons WHERE id = ?").bind(id).first())) fail(404, "not_found", "找不到這支影片");
      await ctx.db.batch([
        w === 1 ? ctx.db.prepare("DELETE FROM reel_weights WHERE scope = 'lesson' AND key = ?").bind(id) : ctx.db.prepare("INSERT INTO reel_weights (scope, key, w) VALUES ('lesson', ?1, ?2) ON CONFLICT(scope, key) DO UPDATE SET w = ?2").bind(id, w),
        audit(ctx.db, s.sub, "reels.tune", "lesson", id, String(w)),
      ]);
      return { id, w };
    },
  ],
];

async function book(ctx: Ctx) {
  const w = await loadWorld(ctx);
  const by = new Map(w.videos.map((v) => [v.id, v]));
  return kwBook(ctx.db, (id) => (by.has(id) ? { t: by.get(id)!.t, p: by.get(id)!.p } : null));
}

/** AI 挑封面：後台「AI 挑封面」那一頁，和編輯教材時的「AI 挑的五張」。 */
import {
  type CandView, type CoverAiBoard, type CoverAll, type CoverCand, type CoverPick, type LessonPicks, type PickState,
  COVER_AI_OFF, aiModel, claudeMicro, isClaude, sayError,
} from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { type Routes, del, get, post } from "../../kernel/router.ts";
import { pubUrl } from "../catalog/cards.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { SHUT_NAME, shutSql } from "../locker/see.ts";
import { type PickRow, basisOf, candsOf, lookerOf, nameOf, pickedToday, putWait, rowOf, seenRows, shotOf, sortOut, putCand, ytRest } from "./pick.ts";

const PAGE = 30;
const view = (x: CoverCand): CandView => ({ sec: x.sec, score: Math.round(x.score), why: x.why ?? "", pic: pubUrl(x.key, 0) });
const stateOf = (r: Pick<PickRow, "status"> | null | undefined): PickState => (r ? (r.status as PickState) : "none");

/** 一支大約多少錢（美元）：看幾格就幾倍；用 Cloudflare 的話在每天免費額度裡是 0。 */
function costOf(model: string, look: number): number {
  const one = { input: 1100, output: 120 };
  return isClaude(model) ? (claudeMicro(model, one.input, one.output) * look) / 1e6 : 0;
}
async function names(b: Base, cat: Catalog, list: readonly PickRow[]): Promise<CoverPick[]> {
  const hashes = list.filter((r) => r.target.startsWith("blob:")).map((r) => r.target.slice(5));
  // 同一份內容只要有一個不是私密的，就照那一個寫（排在後面，蓋過前面的）。
  const found = hashes.length ? await rows<{ hash: string; name: string; shut: number }>(b.db, `SELECT f.hash, f.name, ${shutSql("f")} AS shut FROM locker_files f WHERE f.hash IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL ORDER BY shut DESC`, JSON.stringify(hashes)) : [];
  const files = new Map(found.map((f) => [f.hash, f]));
  return list.flatMap((r): CoverPick[] => {
    const l = r.target.startsWith("lesson:") ? cat.lessons.get(r.target.slice(7)) : null;
    const card = l?.course;
    const f = files.get(r.target.slice(5));
    const title = l ? l.title : f?.shut ? SHUT_NAME : f?.name;
    if (title === undefined) return [];
    return [{ target: r.target, title, sub: card ? card.title : "雲端檔案", path: card ? (l!.no ? `${card.path}?${l!.no}` : card.path) : null, state: stateOf(r), note: sayError(r.note), at: r.at, chosen: r.chosen, manual: !!r.manual, items: !l && f?.shut ? [] : candsOf(r).map(view) }];
  });
}
/** GET /admin/cover-ai */
async function board(c: Ctx): Promise<CoverAiBoard> {
  const [cat, seen, set, by, today, recent] = await Promise.all([
    c.catalog(), seenRows(c), c.settings("coverAi"), lookerOf(c), pickedToday(c),
    rows<PickRow>(c.db, "SELECT * FROM (SELECT * FROM cover_picks WHERE status = 'done' ORDER BY at DESC LIMIT ?1) UNION ALL SELECT * FROM (SELECT * FROM cover_picks WHERE status = 'fail' ORDER BY at DESC LIMIT ?1)", PAGE),
  ]);
  const { groups, auto, rest } = sortOut(c, cat, seen);
  const at = new Map(seen.map((r) => [r.target, r.status]));
  const n = (list: readonly (string | undefined)[], s: string) => list.filter((x) => x === s).length;
  const mine = groups.map((g) => at.get(g.target));
  const files = seen.filter((r) => r.target.startsWith("blob:")).map((r) => r.status);
  return {
    lessons: { all: groups.length, done: n(mine, "done"), wait: n(mine, "wait"), fail: n(mine, "fail"), next: set.on && set.lessons ? auto.length : 0, rest: rest.length },
    files: { done: n(files, "done"), wait: n(files, "wait"), fail: n(files, "fail") },
    today, restUntil: await ytRest(c, cat), by: aiModel(by)?.name ?? by, usd: costOf(by, set.look),
    recent: await names(c, cat, recent.sort((a, b) => b.at.localeCompare(a.at)).slice(0, PAGE)),
  };
}
async function mustOn(c: Ctx) {
  const set = await c.settings("coverAi");
  return set.on ? set : fail(409, "off", COVER_AI_OFF);
}
/** 馬上做一批（一次幾支照設定）；其他的由每 10 分鐘的排程接著做。 */
const soon = (b: Base, target?: string): Promise<void> => enqueue(b, { kind: "media.pick", key: `pick:${target ?? "now"}`, ...(target ? { payload: { target } } : {}) });

/** POST /admin/cover-ai/all { what }：以前沒挑過的，或全部重挑（人選過的不動）。 */
async function all(c: Ctx): Promise<{ n: number }> {
  await mustOn(c);
  const what = (await c.body<{ what?: CoverAll }>()).what;
  const [cat, seen] = await Promise.all([c.catalog(), seenRows(c)]);
  const by = new Map(seen.map((r) => [r.target, r]));
  const { groups, rest } = sortOut(c, cat, seen);
  const list =
    what === "rest" ? rest
    : what === "lessons" ? groups.filter((g) => !by.get(g.target)?.manual && by.get(g.target)?.status !== "wait").map((g) => ({ target: g.target, basis: basisOf(g.lessons[0]!) }))
    : what === "files" ? seen.filter((r) => r.target.startsWith("blob:") && !r.manual && r.status !== "wait")
    : fail(400, "bad", "不知道要挑哪一些");
  await putWait(c, list);
  if (list.length) {
    await write(c.db, [audit(c, "lesson.ai", "lesson", what!, `${what === "rest" ? "把沒挑過的排進去" : what === "lessons" ? "課程影片全部重挑" : "雲端檔案全部重挑"}（${list.length} 支）`)]);
    await soon(c);
  }
  return { n: list.length };
}
/** 不排了：以前挑好的留著，沒挑過的拿掉。 */
async function stop(c: Ctx): Promise<{ n: number }> {
  const n = (await row<{ n: number }>(c.db, "SELECT COUNT(*) n FROM cover_picks WHERE status = 'wait'"))?.n ?? 0;
  await write(c.db, [
    st(c.db, "UPDATE cover_picks SET status = 'done' WHERE status = 'wait' AND picks_json <> '[]'"),
    st(c.db, "DELETE FROM cover_picks WHERE status = 'wait' AND picks_json = '[]'"),
    n ? audit(c, "lesson.ai", "lesson", "stop", `取消排隊（${n} 支）`) : null,
  ]);
  return { n };
}
/** POST /admin/cover-ai/use { target, at }：換成第幾張，之後不再自動換。 */
async function use(c: Ctx): Promise<{ ok: true }> {
  const { target, at } = await c.body<{ target?: string; at?: number }>();
  const r = (await row<PickRow>(c.db, "SELECT * FROM cover_picks WHERE target = ?", String(target ?? ""))) ?? notFound("這支影片");
  const cand = candsOf(r)[Number(at)] ?? notFound("這一張");
  const x = (await shotOf(c, await c.catalog(), r.target)) ?? notFound("這支影片");
  if (x.group && !x.group.lessons.length) return fail(409, "own", "這支影片已經自己選了封面，要換請到編輯課程");
  if (!(await putCand(c, x, cand))) return fail(404, "gone", "這一張圖已經不在了，請再挑一次");
  await run(c.db, "UPDATE cover_picks SET chosen = ?, manual = 1 WHERE target = ?", Number(at), r.target);
  return { ok: true };
}
/** 再挑這一支。 */
async function again(c: Ctx, target: string): Promise<{ ok: true }> {
  await mustOn(c);
  const x = (await shotOf(c, await c.catalog(), target)) ?? fail(409, "no_video", "這支影片沒辦法抓畫面");
  await putWait(c, [{ target, basis: x.basis }], true);
  await soon(c, target);
  return { ok: true };
}
export const pickRoutes: Routes = [
  get("/admin/cover-ai", "page:cover-ai", board),
  post("/admin/cover-ai/run", "page:cover-ai", async (c) => {
    await mustOn(c);
    if (!(await row(c.db, "SELECT 1 x FROM cover_picks WHERE status = 'wait' LIMIT 1"))) return fail(409, "none", "沒有在排隊的");
    await soon(c);
    return { ok: true };
  }),
  post("/admin/cover-ai/all", "page:cover-ai", all),
  del("/admin/cover-ai/wait", "page:cover-ai", stop),
  post("/admin/cover-ai/use", "page:cover-ai", use),
  post("/admin/cover-ai/again", "page:cover-ai", async (c) => again(c, String((await c.body<{ target?: string }>()).target ?? ""))),
];

// ───────────── 編輯教材 ─────────────
/** 這支影片 AI 挑了哪幾張（誰可以看由 studio 檢查）。 */
export async function lessonPicks(c: Ctx, l: Lesson): Promise<LessonPicks> {
  const [r, set, cat] = await Promise.all([rowOf(c, await c.catalog(), l), c.settings("coverAi"), c.catalog()]);
  const x = await shotOf(c, cat, nameOf(l));
  return { state: stateOf(r), items: x ? candsOf(r).map(view) : [], note: sayError(r?.note ?? ""), ...(set.on ? {} : { off: "AI 挑封面目前關著" }) };
}
export async function pickLesson(c: Ctx, l: Lesson): Promise<LessonPicks> {
  const cat = await c.catalog();
  const r = await rowOf(c, cat, l);
  if (r?.status !== "wait") await again(c, r?.target ?? nameOf(l));
  return { state: "wait", items: candsOf(r).map(view), note: "" };
}

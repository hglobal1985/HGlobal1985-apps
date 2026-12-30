/** 後台「AI 挑封面」：總覽（每一支影片 AI 挑的幾張、手動指定、改回自動）、做到哪裡、重挑。 */
import {
  type CandView, type CoverAiBoard, type CoverAll, type CoverCand, type CoverList, type CoverPick, type CoverShow, type PickState,
  COVER_AI_OFF, COVER_SHOWS, aiModel, claudeMicro, isClaude, norm, sayError,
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
import { type PickRow, basisOf, candsOf, isVideo, lookerOf, nameOf, pickedToday, putWait, seenRows, shotOf, sortOut, putCand, wants, ytRest } from "./pick.ts";

/** 總覽一次給幾支：一支有五張圖，太多手機會慢。 */
const PAGE = 24;
const view = (x: CoverCand): CandView => ({ sec: x.sec, score: Math.round(x.score), why: x.why ?? "", pic: pubUrl(x.key, 0) });
const stateOf = (r: Pick<PickRow, "status"> | null | undefined): PickState => (r ? (r.status as PickState) : "none");

/** 一支大約多少錢（美元）：看幾格就幾倍；用 Cloudflare 的話在每天免費額度裡是 0。 */
function costOf(model: string, look: number): number {
  const one = { input: 1100, output: 120 };
  return isClaude(model) ? (claudeMicro(model, one.input, one.output) * look) / 1e6 : 0;
}
/** 總覽的一列還沒帶圖以前：哪一支、標題、屬於哪一種。 */
type Line = Omit<CoverPick, "items"> & { show: CoverShow; order: string };
/** 每一支影片一列（同一段影片放在好幾張卡只算一支），雲端檔案有挑過的也在。最近挑好的在前，還沒挑的照加進來的時間。 */
async function lines(b: Base): Promise<Line[]> {
  const [cat, seen] = await Promise.all([b.catalog(), rows<Omit<PickRow, "picks_json" | "basis">>(b.db, "SELECT target, status, chosen, manual, tries, note, at FROM cover_picks")]);
  const by = new Map(seen.map((r) => [r.target, r]));
  const out: Line[] = [];
  for (const all of cat.plays.values()) {
    const list = all.filter((l) => isVideo(l) && l.course.status !== "archived");
    if (!list.length) continue;
    const r = list.map((l) => by.get(nameOf(l))).find((x) => x);
    const l = list.find((x) => r?.target === nameOf(x)) ?? list[0]!;
    const free = list.some(wants);
    const state = stateOf(r);
    const own = free ? null : { pic: l.cover ? pubUrl(l.cover, l.ver) : l.still ? pubUrl(l.still, l.ver) : null };
    const card = l.course;
    out.push({
      target: r?.target ?? nameOf(l), title: l.title || card.title, sub: card.title, path: l.no ? `${card.path}?${l.no}` : card.path, edit: `/studio/${card.id}?lesson=${l.id}`,
      state, note: sayError(r?.note ?? ""), at: r?.at ?? "", chosen: r?.chosen ?? 0, manual: !!r?.manual, own,
      show: own || r?.manual ? "mine" : state === "done" ? "ai" : state === "fail" ? "fail" : "none", order: state === "done" ? r!.at : "",
    });
  }
  const files = seen.filter((r) => r.target.startsWith("blob:"));
  // 同一份內容只要有一個不是私密的，就照那一個寫（排在後面，蓋過前面的）。
  const found = files.length ? await rows<{ hash: string; name: string; shut: number }>(b.db, `SELECT f.hash, f.name, ${shutSql("f")} AS shut FROM locker_files f WHERE f.hash IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL ORDER BY shut DESC`, JSON.stringify(files.map((r) => r.target.slice(5)))) : [];
  const named = new Map(found.map((f) => [f.hash, f]));
  for (const r of files) {
    const f = named.get(r.target.slice(5));
    if (f) out.push({ target: r.target, title: f.shut ? SHUT_NAME : f.name, sub: "雲端檔案", path: null, edit: null, state: stateOf(r), note: sayError(r.note), at: r.at, chosen: r.chosen, manual: !!r.manual, own: null, show: "files", order: r.at });
  }
  return out.sort((x, y) => y.order.localeCompare(x.order));
}
/** GET /admin/cover-ai/list?show=&q=&after= */
async function list(c: Ctx): Promise<CoverList> {
  const show = COVER_SHOWS.find((x) => x.key === c.q("show"))?.key ?? "all";
  const word = norm(c.q("q") ?? "");
  const found = (await lines(c)).filter((x) => !word || norm(`${x.title} ${x.sub}`).includes(word));
  const n = Object.fromEntries(COVER_SHOWS.map(({ key }) => [key, key === "all" ? found.length : found.filter((x) => x.show === key).length])) as Record<CoverShow, number>;
  const mine = show === "all" ? found : found.filter((x) => x.show === show);
  const from = c.qn("after", 0, 0, 100_000);
  const page = mine.slice(from, from + PAGE);
  const cands = new Map((await rows<Pick<PickRow, "target" | "picks_json">>(c.db, "SELECT target, picks_json FROM cover_picks WHERE target IN (SELECT value FROM json_each(?))", JSON.stringify(page.map((x) => x.target)))).map((r) => [r.target, r]));
  // 私密的雲端檔案：連候選圖都不給看。
  return { items: page.map(({ show: _s, order: _o, ...x }) => ({ ...x, items: x.title === SHUT_NAME ? [] : candsOf(cands.get(x.target)).map(view) })), next: from + PAGE < mine.length ? String(from + PAGE) : null, n };
}
/** GET /admin/cover-ai */
async function board(c: Ctx): Promise<CoverAiBoard> {
  const [cat, seen, set, by, today] = await Promise.all([c.catalog(), seenRows(c), c.settings("coverAi"), lookerOf(c), pickedToday(c)]);
  const { groups, auto, rest } = sortOut(c, cat, seen);
  const at = new Map(seen.map((r) => [r.target, r.status]));
  const n = (list: readonly (string | undefined)[], s: string) => list.filter((x) => x === s).length;
  const mine = groups.map((g) => at.get(g.target));
  const files = seen.filter((r) => r.target.startsWith("blob:")).map((r) => r.status);
  return {
    lessons: { all: groups.length, done: n(mine, "done"), wait: n(mine, "wait"), fail: n(mine, "fail"), next: set.on && set.lessons ? auto.length : 0, rest: rest.length },
    files: { done: n(files, "done"), wait: n(files, "wait"), fail: n(files, "fail") },
    today, restUntil: await ytRest(c, cat), by: aiModel(by)?.name ?? by, usd: costOf(by, set.look),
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
/** 把第幾張換上去。manual＝人指定的，之後不再自動換。 */
async function puton(c: Ctx, target: string, at: number, manual: boolean): Promise<{ ok: true }> {
  const r = (await row<PickRow>(c.db, "SELECT * FROM cover_picks WHERE target = ?", target)) ?? notFound("這支影片");
  const cand = candsOf(r)[at] ?? notFound("這一張");
  const x = (await shotOf(c, await c.catalog(), r.target)) ?? notFound("這支影片");
  if (x.group && !x.group.lessons.length) return fail(409, "own", "這支影片已經自己選了封面，要換請到編輯課程");
  if (!(await putCand(c, x, cand))) return fail(404, "gone", "這一張圖已經不在了，請再挑一次");
  await run(c.db, "UPDATE cover_picks SET chosen = ?, manual = ? WHERE target = ?", at, manual ? 1 : 0, r.target);
  return { ok: true };
}
/** POST /admin/cover-ai/use { target, at }：手動指定第幾張。 */
async function use(c: Ctx): Promise<{ ok: true }> {
  const { target, at } = await c.body<{ target?: string; at?: number }>();
  return puton(c, String(target ?? ""), Number(at), true);
}
/** POST /admin/cover-ai/auto { target }：不指定了，換回 AI 覺得最好的那一張；之後影片有變又會自動重挑。 */
const auto = async (c: Ctx): Promise<{ ok: true }> => puton(c, String((await c.body<{ target?: string }>()).target ?? ""), 0, false);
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
  get("/admin/cover-ai/list", "page:cover-ai", list),
  post("/admin/cover-ai/run", "page:cover-ai", async (c) => {
    await mustOn(c);
    if (!(await row(c.db, "SELECT 1 x FROM cover_picks WHERE status = 'wait' LIMIT 1"))) return fail(409, "none", "沒有在排隊的");
    await soon(c);
    return { ok: true };
  }),
  post("/admin/cover-ai/all", "page:cover-ai", all),
  del("/admin/cover-ai/wait", "page:cover-ai", stop),
  post("/admin/cover-ai/use", "page:cover-ai", use),
  post("/admin/cover-ai/auto", "page:cover-ai", auto),
  post("/admin/cover-ai/again", "page:cover-ai", async (c) => again(c, String((await c.body<{ target?: string }>()).target ?? ""))),
];

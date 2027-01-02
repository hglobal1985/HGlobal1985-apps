/** 後台「短影音成效」：數字從加總表讀，排行和建議用 packages/shared/src/reel-stats.ts 算；可以直接把一支調成少出現、照建議改比例。 */
import { type ReelStats, type ReelStatsPage, STAT_DAYS, STAT_WHO, type StatVideo, type StatWho, addDays, neverShown, setWant, statView, tagKind, tagName, tipOf, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { coverOf, lessonPic, pubUrl, seriesPath, brandPath } from "../catalog/index.ts";
import { lessonTags } from "../catalog/access.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { type Clip, clipsOf } from "./clips.ts";
import { type Film, filmPic, filmReel, filmsSafe } from "./films.ts";
import { poolOf, usualOf } from "./pool.ts";
import { smoothOf } from "./smooth.ts";


const daysOf = (v: string | null) => STAT_DAYS.find((d) => String(d) === v) ?? 7;
async function load(c: Ctx, days: number): Promise<ReelStats & { since: string | null }> {
  const from = days ? addDays(twDay(c.ms), 1 - days) : "";
  const sum = (list: readonly string[]) => list.map((k) => `SUM(${k}) AS ${k}`).join(", ");
  const [[numbers, daily, hours, starts, since], pool, usual, clips, doc, tips, cat, films] = await Promise.all([
    many<[ReelStats["rows"][number], ReelStats["daily"][number], ReelStats["hours"][number], ReelStats["starts"][number], { day: string | null }]>(
      c.events,
      st(c.events, `SELECT reel AS id, who, ${sum(["shows", "skips", "s10", "s30", "fulls", "agains", "secs", "opens", "likes", "views"])} FROM reel_days WHERE day >= ? GROUP BY reel, who`, from),
      st(c.events, `SELECT day, who, ${sum(["shows", "skips", "fulls"])} FROM reel_days WHERE day >= ? GROUP BY day, who`, from),
      st(c.events, "SELECT hour, who, SUM(shows) AS shows FROM reel_hours WHERE day >= ? GROUP BY hour, who", from),
      st(c.events, `SELECT reel AS id, plat, first = 1 AS first, ${sum(["n", "secs", "b1", "b2", "b4", "b8", "fails"])} FROM reel_starts WHERE day >= ? GROUP BY reel, plat, first`, from),
      st(c.events, "SELECT MIN(day) AS day FROM reel_days"),
    ),
    poolOf(c), usualOf(c), clipsOf(c), c.settings("topics"), c.settings("reel_tips"), c.catalog(), filmsSafe(c),
  ]);
  const today = twDay(c.ms);
  const shown = new Set(numbers.map((x) => x.id));
  const wx = await Promise.all(films.list.filter((x) => shown.has(filmReel(x.id))).map((x) => filmVideo(c, x)));
  const gone = [...new Set(numbers.map((x) => x.id))].flatMap((id) => (pool.at.has(id) ? [] : (cat.lessons.get(id) ?? [])));
  return {
    rows: numbers, daily, hours, doc, since: since[0]?.day ?? null,
    starts: starts.map((x) => ({ ...x, first: !!x.first })),
    videos: [
      ...pool.list.map((x) => videoOf(x.l, x.tags, usual[x.id] ?? 0.002)),
      ...gone.map((l) => ({ ...videoOf(l, lessonTags(l), 0), off: true })),
      ...clips.map((x) => clipVideo(cat, x)),
      ...wx,
    ],
    names: Object.fromEntries([...new Set(pool.list.flatMap((x) => x.tags))].map((t) => [t, labelOf(cat, t)])),
    no: Object.entries(tips.no).filter(([, until]) => until > today).map(([k]) => k),
  };
}
const videoOf = (l: Lesson, tags: string[], w: number): StatVideo => ({ id: l.id, title: l.title, course: l.course.title, path: `${l.course.path}?${l.course.nos.get(l.id) ?? `lesson=${l.id}`}`, pic: lessonPic(l)?.src ?? null, tags, w });
const filmVideo = async (c: Ctx, x: Film): Promise<StatVideo> => ({ id: filmReel(x.id), title: x.title, course: x.from, path: `/f/${x.id}`, pic: await filmPic(c, x), tags: [], w: 0, clip: true });
function clipVideo(cat: Catalog, x: Clip): StatVideo {
  const s = x.kind === "series" ? cat.series.get(x.target) : undefined;
  const b = x.kind === "brand" ? cat.brands.get(x.target) : undefined;
  return { id: `clip:${x.id}`, title: x.title, course: s?.title || s?.name || b?.name || "", path: s ? seriesPath(s) : b ? brandPath(b) : "/", pic: x.cover ? pubUrl(x.cover) : (s && coverOf(s.art)?.src) ?? null, tags: [], w: 0, clip: true };
}
function labelOf(cat: Catalog, tag: string): string {
  const id = tagName(tag);
  const kind = tagKind(tag);
  if (kind === "brand") return cat.brands.get(id)?.name ?? "";
  if (kind === "series") return cat.series.get(id)?.title || cat.series.get(id)?.name || "";
  return id;
}

/** ?days=7|30|90|0（0＝全部時間）、?who=身分（不寫＝全部）、?self=1＝超級管理員自己滑的也算。 */
const whoOf = (c: Ctx): StatWho | "all" => STAT_WHO.find((w) => w.key === c.q("who"))?.key ?? "all";
export async function statsPage(c: Ctx): Promise<ReelStatsPage> {
  const [s, tune, smooth] = await Promise.all([
    load(c, daysOf(c.q("days"))),
    c.settings("reel_tune"),
    smoothOf(c),
  ]);
  return { ...statView(s, whoOf(c), c.q("self") === "1"), since: s.since, tune: tune.lesson, smooth };
}
/** 這段時間一次都沒有出現過的影片，一頁 40 支。 */
export async function neverPage(c: Ctx): Promise<{ items: StatVideo[]; next: string | null }> {
  const list = neverShown(await load(c, daysOf(c.q("days"))), whoOf(c), c.q("self") === "1");
  const from = c.qn("after", 0, 0, list.length);
  return { items: list.slice(from, from + 40), next: from + 40 < list.length ? String(from + 40) : null };
}
/** 成效頁上的建議：yes＝照建議改比例；不要的 30 天內不再出現。 */
export async function answerTip(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { key, yes, days } = await c.body<{ key?: string; yes?: boolean; days?: number }>();
  const [, kind, group] = /^(partner|consumer|outsider):([\w-]{1,24}):(?:less|more)$/.exec(key ?? "") ?? [];
  if (!kind || !group) return fail(400, "bad_tip", "找不到這個建議");
  if (yes) {
    const s = await load(c, daysOf(String(days ?? 7)));
    const tip = tipOf(s, [kind as "partner"]);
    if (!tip || tip.key !== key) return fail(409, "changed", "數字已經更新，請重新整理再看一次建議");
    const next = setWant(s.doc, tip.who, group, { n: tip.to });
    return { undo: (await saveSetting(c, "topics", next, undefined, "已照建議改好", `照成效建議：「${tip.name}」每 100 支 ${tip.from} → ${tip.to}`)).undo };
  }
  const had = (await loadSetting(c, "reel_tips")).value;
  return { undo: (await saveSetting(c, "reel_tips", { no: { ...had.no, [key!]: addDays(twDay(c.ms), 30) } }, undefined, "這個建議先不要")).undo };
}
/** 這一支調成幾倍（0＝不要出現、0.5＝少出現、1＝平常）。 */
export async function weighLesson(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { id, w } = await c.body<{ id?: string; w?: number }>();
  const l = (await c.catalog()).lessons.get(id ?? "");
  if (!l) return notFound("這支影片");
  if (typeof w !== "number" || !(w >= 0 && w <= 5)) return fail(400, "bad_weight", "倍數不正確");
  const had = (await loadSetting(c, "reel_tune")).value;
  const words = w === 0 ? "不要出現" : w < 1 ? "少出現" : w === 1 ? "平常" : "多出現";
  return { undo: (await saveSetting(c, "reel_tune", { lesson: { ...had.lesson, [l.id]: w } }, undefined, `已改成${words}`, `「${l.title}」${words}`)).undo };
}

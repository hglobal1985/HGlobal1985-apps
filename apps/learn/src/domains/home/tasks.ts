/** 三件小事：替這位會員挑今天適合的幾件，做到多少由系統自己看。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf, unitsList } from "../../kernel/org.ts";
import { type HomeTask, KINDS, ROLE_CODES, type Task, type TaskOptions, type TaskPerson, type TaskPreview, type TaskSetting, addDays, cleanTasks, isHq, pickTasks, taskDo, taskDue, taskFor, taskLine, twDay } from "../../shared.ts";
import { type Catalog, type Course, type CourseGate, type Lesson, seriesPath } from "../catalog/index.ts";
import { targetName } from "../achieve/badges.ts";
import { HOMEWORK, shown } from "../find/heads.ts";

/** 今天做了什麼（data.ts 一次查齊）。 */
export type Today = {
  /** 今天看課幾秒。 */
  seconds: number;
  /** 看完的影片 → 哪一天看完的。 */
  finished: ReadonlyMap<string, string>;
  reels: number;
  /** 今天報名了哪幾門、留言幾則、分享幾次、看課表、打開過哪些網址。 */
  orders: readonly string[];
  comments: number;
  did: ReadonlyMap<string, number>;
};
/** 今天之後可以報名、我還沒報名的活動。 */
export function openEvents(g: CourseGate, list: readonly Course[], today: string): Course[] {
  return shown(g, list, today).filter((x) => x.needsEnroll && x.starts && (x.ends ?? x.starts) >= today && !g.enrolled.has(x.id) && !g.pending.has(x.id) && g.course(x).why === "enroll").sort((a, b) => a.starts!.localeCompare(b.starts!));
}
type Where = { cat: Catalog; g: CourseGate; today: string; events: readonly Course[]; levels: ReadonlyMap<string, number>; person: TaskPerson };
/** 看完一門課裡的幾支：今天的、全部看完是不是在今天以前。 */
function progress(d: Today, list: readonly Lesson[], today: string): { now: number; old: boolean } {
  const days = list.map((l) => d.finished.get(l.play));
  return { now: days.filter((x) => x === today).length, old: list.length > 0 && days.every((x) => x && x < today) };
}
/** 一件事現在的樣子；不適合他（看過了、沒有中心、沒有活動）的是 null。 */
function look(w: Where, t: Task, d: Today | null, resume: string | null): { name: string; now: number; href: string } | null {
  const { cat, g, today } = w;
  const did = (what: string) => d?.did.get(what) ?? 0;
  switch (t.do) {
    case "continue": return { name: "", now: Math.floor((d?.seconds ?? 0) / 60), href: resume ?? "/find" };
    case "lesson": {
      const l = cat.plays.get(t.target)?.find((x) => g.lesson(x).open);
      if (!l || (d && (d.finished.get(l.play) ?? today) < today)) return null;
      const no = l.course.nos.get(l.id);
      return { name: l.title, now: Number(d?.finished.get(l.play) === today), href: no ? `${l.course.path}?${no}` : l.course.path };
    }
    case "course": {
      const x = cat.courses.get(t.target);
      if (!x || !g.course(x).open || !x.learn.length) return null;
      const p = d && progress(d, x.learn, today);
      return p?.old ? null : { name: x.title, now: p?.now ?? 0, href: x.path };
    }
    case "series": {
      const s = cat.series.get(t.target);
      const list = (s?.courses ?? []).filter((x) => x.status === "published" && g.course(x).see).flatMap((x) => x.learn);
      const p = d && progress(d, list, today);
      return !s || !list.length || p?.old ? null : { name: s.title || s.name, now: p?.now ?? 0, href: seriesPath(s) };
    }
    case "reels": return { name: "", now: d?.reels ?? 0, href: "/reels" };
    case "schedule": {
      const slug = w.person.unit && cat.slugOf.get(`center:${w.person.unit}`);
      return w.person.unit ? { name: "", now: did("schedule"), href: `/${slug ?? `center/${w.person.unit}`}` } : null;
    }
    case "homework": return { name: "", now: did(`task:${t.id}`), href: HOMEWORK };
    case "enroll": {
      const today_ = d?.orders ?? [];
      if (t.target) {
        const x = cat.courses.get(t.target);
        return !x || (!w.events.includes(x) && !today_.includes(x.id)) ? null : { name: x.title, now: Number(today_.includes(x.id)), href: x.path };
      }
      return w.events.length || today_.length ? { name: "", now: today_.length, href: w.events[0]?.path ?? "/find" } : null;
    }
    case "comment": return { name: "", now: d?.comments ?? 0, href: resume ?? "/find" };
    case "share": return { name: "", now: did("share"), href: resume ?? "/find" };
    case "link": return t.target ? { name: "", now: did(`task:${t.id}`), href: t.target } : null;
  }
}
/** 適合這個人、今天該出現的，照清單的順序。 */
const fitting = (w: Where, set: TaskSetting, d: Today | null, resume: string | null) =>
  set.list.flatMap((t) => {
    if (!t.on || !taskFor(t.who, w.person, w.levels)) return [];
    const events = t.do === "enroll" && t.target ? [w.cat.courses.get(t.target)?.starts ?? ""] : w.events.map((x) => x.starts!);
    if (!taskDue(t.when, w.today, events)) return [];
    const now = look(w, t, d, resume);
    return now ? [{ t, now }] : [];
  });
const levelsOf = async (b: Base): Promise<ReadonlyMap<string, number>> => new Map((await ranksOf(b)).map((r) => [r.code, r.level]));

/** 首頁的三件小事。resume＝上次看到哪裡的網址。 */
export async function tasksFor(c: Ctx, set: TaskSetting, d: Today, resume: string | null): Promise<HomeTask[]> {
  const v = c.viewer;
  if (!v || !set.on) return [];
  const [cat, g, levels] = await Promise.all([c.catalog(), c.gate(), levelsOf(c)]);
  const today = twDay(c.ms);
  const person: TaskPerson = { kind: v.kind, rankLevel: v.rankLevel, unit: v.center?.id ?? null, roles: v.roles.map((r) => r.role) };
  const fit = fitting({ cat, g, today, events: openEvents(g, cat.list, today), levels, person }, set, d, resume);
  const by = new Map(fit.map((x) => [x.t, x.now]));
  return pickTasks(fit.map((x) => x.t), set.n, today).map((t) => {
    const x = by.get(t)!;
    const it = taskDo(t.do)!;
    const n = it.unit ? t.n : 1;
    return { id: t.id, do: t.do, icon: it.icon, title: taskLine(t, x.name), now: Math.min(n, x.now), n, unit: it.unit ?? "", done: x.now >= n, href: x.href };
  });
}

/** GET /admin/tasks/options：選「給誰看」用的獎銜、中心；清單裡指定的那幾樣叫什麼名字。 */
export async function taskOptions(c: Ctx): Promise<TaskOptions> {
  const [cat, ranks, units, set] = await Promise.all([c.catalog(), ranksOf(c), unitsList(c), c.settings("tasks")]);
  const names: Record<string, string> = {};
  for (const t of set.list) {
    if (!t.target || t.do === "link") continue;
    names[t.target] = targetName(cat, { kind: t.do === "lesson" ? "lesson" : t.do === "series" ? "series_done" : "course", target: t.target });
  }
  return { ranks: ranks.filter((r) => r.level > 0).map(({ code, name, level }) => ({ code, name, level })), units: units.filter((u) => u.active && (u.kind === "center" || u.kind === "hq")).map(({ id, name }) => ({ id, name })), names };
}

/** POST /admin/tasks/preview { person, set? }：這種會員接下來七天會看到哪幾件（set＝還沒存的清單也可以先看）。 */
export async function previewTasks(c: Ctx): Promise<TaskPreview> {
  if (!isHq(c.viewer)) return fail(403, "no_page", "這一頁只有總部可以用");
  const body = await c.body<{ person?: Partial<TaskPerson>; set?: unknown }>();
  const p = body.person ?? {};
  const person: TaskPerson = {
    kind: KINDS.find((k) => k === p.kind) ?? "partner", rankLevel: Number.isFinite(p.rankLevel) ? Number(p.rankLevel) : 0, unit: typeof p.unit === "string" && p.unit ? p.unit : null,
    roles: ROLE_CODES.filter((r) => Array.isArray(p.roles) && p.roles.includes(r)),
  };
  const [cat, g, levels, saved] = await Promise.all([c.catalog(), c.gate(), levelsOf(c), c.settings("tasks")]);
  const set = body.set ? cleanTasks(body.set) : saved;
  const first = twDay(c.ms);
  // 用這種身分看得到的來挑，不可以拿總部自己的權限去看。
  const events = cat.list.filter((x) => x.status === "published" && x.needsEnroll && x.starts && (x.ends ?? x.starts) >= first);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i)).map((day) => {
    const w: Where = { cat, g, today: day, events: events.filter((x) => (x.ends ?? x.starts!) >= day), levels, person };
    const fit = fitting(w, set, null, null);
    const name = new Map(fit.map((x) => [x.t, x.now.name]));
    return { day, items: pickTasks(fit.map((x) => x.t), set.n, day).map((t) => ({ id: t.id, line: taskLine(t, name.get(t)) })) };
  });
  return { days };
}

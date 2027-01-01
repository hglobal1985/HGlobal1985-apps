/** 後台「逐字稿」：現在做到哪、每一支的狀態、先做哪一些、停下來、再試、看內容、請 Claude 重校、刪掉。 */
import { DEPOT, DEPOT_NAME, type SpeechBoard, type SpeechDetail, type SpeechGroup, type SpeechRow, type SpeechState, SPEECH_STATE, aiModel, neuronsUsd, norm, sayError, speechBusy } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { pausedBy } from "../../kernel/guard.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { spendStop } from "../../kernel/spend.ts";
import { hasRoom, limits, modelFor, monthOver, resumesAt, usageDay } from "../ai/gate.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { type Lock, SHUT_NAME, isShut } from "../locker/see.ts";
import type { Cut } from "./cut.ts";
import { fixerFor } from "./glossary.ts";
import { openGrant } from "./paid.ts";
import { polishAgain, polishSpent, polishStop } from "./polish.ts";
import { type Wanted, chosen, keysOf, minutesOf } from "./pick.ts";
import { PART, countHave, lessonsBySrc } from "./src.ts";
import { type Pull, isPaused, pullSay, pullsNow } from "./pull-list.ts";
import { pullBoard } from "./pulls.ts";
import { type Row, haveOf, linesOf, partsOf, rowOf, stateOf } from "./store.ts";
import { batchRest, batchShare, dropSpeech, queueSpeech, stopSpeech } from "./work.ts";
import { soundFiles } from "./youtube.ts";

type Light = Pick<Row, "src" | "state" | "parts" | "have_json" | "note" | "stage" | "prio" | "lane" | "audio_key" | "updated_at">;
const LIGHT = "SELECT src, state, parts, have_json, note, stage, prio, lane, audio_key, updated_at FROM transcripts";
/** 哪些影片有聲音、還沒有的拿到哪裡：每一支的狀態、說明都要看。 */
type Sounds = { has: ReadonlyMap<string, string>; pulls: ReadonlyMap<string, Pull>; /** 自動只拿幾分鐘以上的。 */ min: number };
const soundsOf = async (b: Base): Promise<Sounds> => {
  const [has, pulls, { aheadMin }] = await Promise.all([soundFiles(b), pullsNow(b), b.settings("ytAudio")]);
  return { has, pulls, min: aheadMin };
};
/** id 是空白＝會員的私密檔案：不寫檔名、不給連過去。 */
type Files = Map<string, { id: string; name: string; owner: string }>;

function rowFor(src: string, using: readonly Lesson[] | undefined, r: Light | undefined, files: Files, sounds: Sounds): SpeechRow {
  const l = using?.[0];
  const f = files.get(src);
  const no = l && l.course.nos.get(l.id);
  const ready = countHave(haveOf(r ?? null));
  const total = minutesOf(using, r);
  const state = stateOf(r, sounds.has);
  const pull = sounds.pulls.get(src.slice(3));
  return {
    src, title: l?.title || f?.name || src, where: l ? `${l.course.title}${(using?.length ?? 0) > 1 ? `，另外 ${using!.length - 1} 個地方` : ""}` : (f?.owner ?? "已經沒有在用"),
    path: l ? `${l.course.path}${no ? `?${no}` : ""}` : f?.id ? `/f/${f.id}` : "",
    state, ready: Math.min(ready, total), total, note: state === "sound" ? pullSay(pull, isPaused(using ?? [], sounds.min, pull, r) ? "比較短，先暫停；按「優先轉」就會去拿聲音" : "") : r?.stage || sayError(r?.note ?? ""), minutes: total, first: (r?.prio ?? 0) > 0, updatedAt: r?.updated_at ?? null,
  };
}
/** 只有雲端檔案在用的那幾支：檔名和主人是誰。 */
async function filesFor(b: Base, list: readonly string[]): Promise<Files> {
  if (!list.length) return new Map();
  const got = await rows<Lock & { src: string; id: string; name: string }>(b.db, "SELECT t.src, f.id, f.name, f.owner_id, f.level, f.rule_json FROM transcript_files t JOIN locker_files f ON f.id = t.file_id WHERE t.src IN (SELECT value FROM json_each(?))", JSON.stringify(list));
  // 同一支影片只要有一個不是私密的，就照那一個寫（排在後面，蓋過前面的）。
  got.sort((a, z) => Number(isShut(z)) - Number(isShut(a)));
  const cards = await b.roster.cards([...new Set(got.map((x) => x.owner_id))]).catch(() => new Map<string, { name: string }>());
  return new Map(got.map((x) => [x.src, { ...(isShut(x) ? { id: "", name: SHUT_NAME } : { id: x.id, name: x.name }), owner: x.owner_id === DEPOT ? DEPOT_NAME : `${cards.get(x.owner_id)?.name ?? "會員"}的雲端檔案` }]));
}
async function rowsFor(b: Base, cat: Catalog, list: readonly { src: string; r: Light | undefined }[]): Promise<SpeechRow[]> {
  const by = lessonsBySrc(cat);
  const [files, sounds] = await Promise.all([filesFor(b, list.filter((x) => !by.has(x.src)).map((x) => x.src)), soundsOf(b)]);
  return list.map((x) => rowFor(x.src, by.get(x.src), x.r, files, sounds));
}
/** 一分鐘的聲音用幾點額度。 */
const perMinute = async (b: Base): Promise<number> => aiModel(await modelFor(b, "transcribe"))?.neurons?.minute ?? 47;

export async function board(c: Ctx): Promise<SpeechBoard> {
  const [all, sounds, { pull }, set, used, each, lim, over, cat, spent, why, rough, grant, held, room] = await Promise.all([
    rows<Light>(c.db, LIGHT), soundFiles(c), pullBoard(c),
    c.settings("speech"),
    row<{ mine: number; all: number }>(c.db, "SELECT COALESCE((SELECT neurons FROM ai_job_days WHERE day = ?1 AND job = 'transcribe'), 0) AS mine, COALESCE((SELECT neurons FROM ai_usage WHERE day = ?1), 0) AS \"all\"", usageDay(c)),
    perMinute(c), limits(c), monthOver(c), c.catalog(), polishSpent(c), polishStop(c),
    row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM transcript_parts WHERE polished_at IS NULL AND edited_at IS NULL"),
    openGrant(c), pausedBy(c), c.settings("speech").then((s) => hasRoom(c, batchShare(s, c.ms))),
  ]);
  const by = lessonsBySrc(cat);
  const counts = countStates(by, all, sounds);
  const open = all.filter((r) => speechBusy(r.state));
  const leftMinutes = open.reduce((n, r) => n + Math.max(0, minutesOf(by.get(r.src), r) - countHave(haveOf(r))), 0);
  const cap = Math.floor((lim.daily * set.share) / 100);
  const day = cap / each;
  const running = await rowsFor(c, cat, open.filter((r) => r.state === "work").sort((a, z) => z.updated_at.localeCompare(a.updated_at)).slice(0, 8).map((r) => ({ src: r.src, r })));
  return {
    counts, leftMinutes, days: day > 0 ? Math.ceil(leftMinutes / day) : 0, running, on: set.on,
    today: { minutes: Math.round((used?.mine ?? 0) / each), left: Math.max(0, Math.floor((cap - (used?.all ?? 0)) / each)), resetsAt: resumesAt(c) },
    paid: { usd: neuronsUsd(over), cap: (await c.settings("ai")).monthUsd, open: grant, why: await spendStop(c, "ai") },
    polish: { left: rough?.n ?? 0, usd: Math.round(spent / 10_000) / 100, cap: set.polishUsd, why },
    held: held ? "用量保全正在暫停背景工作，恢復後會自動接著轉" : !set.on ? "整批轉文字的總開關關著（會員自己的檔案照常轉）" : room ? "" : batchRest(set, c.ms),
    pull,
  };
}

// ---------- 每一支的狀態 ----------
/** 每一種幾支：上面的卡、篩選、按鈕都用這一份（和下面列出來的是同一批：課程用到的，加上會員自己檔案的）。 */
function countStates(by: ReadonlyMap<string, readonly Lesson[]>, all: readonly Light[], sounds: ReadonlyMap<string, string>): Record<SpeechState, number> {
  const counts = Object.fromEntries(Object.keys(SPEECH_STATE).map((k) => [k, 0])) as Record<SpeechState, number>;
  for (const r of all) counts[stateOf(r, sounds)]++;
  const had = new Set(all.map((r) => r.src));
  for (const src of by.keys()) if (!had.has(src)) counts.none++;
  return counts;
}
export const FILTERS = { all: "全部", done: "完成", busy: "進行中", sound: "等聲音", none: "還沒做", bad: "沒做成", stopped: "先停下來" } as const;
type Filter = keyof typeof FILTERS;
const fits = (f: Filter, s: SpeechState): boolean => (f === "all" ? true : f === "busy" ? speechBusy(s) && s !== "sound" : f === "bad" ? s === "failed" : f === s);
const ORDER: SpeechState[] = ["work", "wait", "failed", "queued", "sound", "stopped", "none", "done"];
const SIZE = 50;
/** 一次 50 筆；搜尋課名、標題、上台的人、檔名。 */
export async function listAll(c: Ctx): Promise<{ items: SpeechRow[]; next: string | null; total: number }> {
  const want = c.q("state") ?? "all";
  const f: Filter = Object.hasOwn(FILTERS, want) ? (want as Filter) : "all";
  // by＋id＝只看這個系列、這門課、這個中心的。
  const [q, group, id] = [norm(c.q("q") ?? ""), c.q("by") ?? "", c.q("id") ?? ""];
  const [cat, all, sounds] = await Promise.all([c.catalog(), rows<Light>(c.db, LIGHT), soundsOf(c)]);
  const by = lessonsBySrc(cat);
  const had = new Map(all.map((r) => [r.src, r]));
  const states = new Map(all.map((r) => [r.src, stateOf(r, sounds.has)]));
  const extra = all.filter((r) => !by.has(r.src)).map((r) => r.src);
  const files = id ? (new Map() as Files) : await filesFor(c, extra);
  const hit = (src: string): boolean => {
    const using = by.get(src);
    if (id && !using?.some((l) => keysOf(l, group).some((k) => k.id === id))) return false;
    if (!q) return true;
    const text = using ? using.map((l) => `${l.title} ${l.course.title} ${l.people.map((p) => p.person.name).join(" ")}`).join(" ") : `${files.get(src)?.name ?? ""} ${files.get(src)?.owner ?? ""}`;
    return norm(text).includes(q);
  };
  const list = [...by.keys(), ...(id ? [] : extra)].filter((src) => fits(f, states.get(src) ?? "none") && hit(src));
  const rank = (src: string): number => ORDER.indexOf(states.get(src) ?? "none");
  list.sort((a, z) => rank(a) - rank(z) || (had.get(z)?.prio ?? 0) - (had.get(a)?.prio ?? 0) || (had.get(z)?.updated_at ?? "").localeCompare(had.get(a)?.updated_at ?? ""));
  const from = Math.max(0, Number(c.q("after") ?? 0) || 0);
  const page = list.slice(from, from + SIZE);
  return { items: page.map((src) => rowFor(src, by.get(src), had.get(src), files, sounds)), next: from + SIZE < list.length ? String(from + SIZE) : null, total: list.length };
}

// ---------- 挑對象：系列、課程、中心 ----------
export async function groups(c: Ctx): Promise<{ items: SpeechGroup[] }> {
  const by = c.q("by") ?? "series";
  const [cat, all] = await Promise.all([c.catalog(), rows<Pick<Light, "src" | "state" | "parts">>(c.db, "SELECT src, state, parts FROM transcripts")]);
  const had = new Map(all.map((r) => [r.src, r]));
  const out = new Map<string, SpeechGroup & { seen: Set<string> }>();
  for (const [src, using] of lessonsBySrc(cat)) {
    const r = had.get(src);
    const minutes = minutesOf(using, r);
    for (const l of using)
      for (const k of keysOf(l, by)) {
        const g = out.get(k.id) ?? { ...k, n: 0, done: 0, busy: 0, failed: 0, minutes: 0, seen: new Set<string>() };
        out.set(k.id, g);
        if (g.seen.has(src)) continue;
        g.seen.add(src);
        g.n++;
        g.minutes += minutes;
        if (r?.state === "done") g.done++;
        else if (r?.state === "failed") g.failed++;
        else if (r && r.state !== "stopped") g.busy++;
      }
  }
  // 還沒做完的在前面，同樣的照支數多的。
  const items = [...out.values()].map(({ seen: _, ...g }) => g).sort((a, z) => Number(a.done >= a.n) - Number(z.done >= z.n) || z.n - z.done - (a.n - a.done) || a.title.localeCompare(z.title, "zh-Hant"));
  return { items };
}
/** 已經整支做好的不用再排。 */
async function notDone(c: Ctx, list: readonly string[]): Promise<string[]> {
  const had = new Map((await rows<Pick<Row, "src" | "state">>(c.db, "SELECT src, state FROM transcripts WHERE src IN (SELECT value FROM json_each(?))", JSON.stringify(list))).map((r) => [r.src, r.state]));
  return list.filter((src) => had.get(src) !== "done");
}
export async function start(c: Ctx): Promise<{ n: number }> {
  const b = await c.body<Wanted & { first?: unknown; again?: unknown }>();
  const again = b.again === true;
  const all = await chosen(c, b);
  const list = again ? all : await notDone(c, all);
  if (!list.length) return all.length ? { n: 0 } : fail(400, "empty", "沒有選到任何影片");
  if (again && list.length > 1) return fail(400, "many", "從頭重做一次只能一支一支來");
  const n = await queueSpeech(c, list, { lane: "batch", by: c.me.id, first: b.first === true || again, again });
  await audit(c, again ? "speech.redo" : "speech.start", "speech", list[0]!, `${n} 支`).run();
  return { n };
}
export async function stop(c: Ctx): Promise<{ n: number }> {
  return { n: await stopSpeech(c, await chosen(c, await c.body<Wanted>())) };
}

// ---------- 看一支 ----------
async function mustRow(c: Ctx): Promise<Row> {
  const src = c.q("src") ?? "";
  return (src && (await rowOf(c, src))) || notFound("這份逐字稿");
}
export async function detail(c: Ctx): Promise<SpeechDetail> {
  const r = await mustRow(c);
  const cat = await c.catalog();
  const [[head], lines, raw, now, fix, times] = await Promise.all([
    rowsFor(c, cat, [{ src: r.src, r }]), linesOf(c, r.src), partsOf(c, r.src, 0, undefined, true), partsOf(c, r.src, 0, undefined, false), fixerFor(c),
    rows<{ part: number; polished_at: string | null; edited_at: string | null }>(c.db, "SELECT part, polished_at, edited_at FROM transcript_parts WHERE src = ?", r.src),
  ]);
  const by = new Map(times.map((x) => [x.part, x]));
  const old = new Map(raw.map((p) => [p.part, p.lines]));
  const changes = now.flatMap((p) => diffLines(p.part, old.get(p.part) ?? [], p.lines, by.get(p.part)?.edited_at ? "person" : "ai")).map((x) => ({ ...x, after: fix(x.after) }));
  const real = times.filter((x) => x.polished_at && x.polished_at !== "-").length;
  // 只有會員的私密檔案在用：看得到做到哪裡，看不到裡面的字。
  const shut = head!.title === SHUT_NAME && !head!.path;
  return { row: head!, lines: shut ? [] : lines, raw: r.raw_view === 1, polish: { done: real, total: times.length, usd: Math.round(r.polish_micro / 1000) / 1000 }, changes: shut ? [] : changes.slice(0, 400) };
}
/** 同一個時間的句子前後不一樣＝改過；整句不見了＝刪掉。 */
function diffLines(part: number, was: readonly Cut[], now: readonly Cut[], who: "ai" | "person"): SpeechDetail["changes"] {
  const left = new Map(now.map((x) => [x[0], x[2]]));
  return was.flatMap(([a, , t]) => {
    const after = left.get(a) ?? "";
    return after === t ? [] : [{ sec: Math.floor(part * PART + a), before: t, after, by: who }];
  });
}
/** 給大家看哪一種：校過、改過的（平常），或剛聽寫出來的原始聽稿。 */
export async function pickView(c: Ctx): Promise<SpeechDetail> {
  const r = await mustRow(c);
  const { raw } = await c.body<{ raw?: unknown }>();
  await run(c.db, "UPDATE transcripts SET raw_view = ? WHERE src = ?", raw === true ? 1 : 0, r.src);
  return detail(c);
}
export async function repolish(c: Ctx): Promise<{ note: string }> {
  const r = await mustRow(c);
  const why = await polishStop(c);
  if (why) return fail(409, "stopped", why);
  await polishAgain(c, r.src);
  await enqueue(c, { kind: "speech.polish", key: "speech.polish" });
  return { note: "Claude 開始重新校稿了，幾分鐘後好" };
}
export async function remove(c: Ctx): Promise<{ ok: true }> {
  const r = await mustRow(c);
  await dropSpeech(c, r.src);
  await audit(c, "speech.remove", "speech", r.src, "整份逐字稿").run();
  return { ok: true };
}

/** 剛動過的那幾支現在的樣子。 */
export async function rowsBySrc(b: Base, list: readonly string[]): Promise<SpeechRow[]> {
  const had = new Map((await rows<Light>(b.db, `${LIGHT} WHERE src IN (SELECT value FROM json_each(?))`, JSON.stringify(list))).map((r) => [r.src, r]));
  return rowsFor(b, await b.catalog(), list.map((src) => ({ src, r: had.get(src) })));
}
const failedRows = (b: Base) => rows<Light>(b.db, `${LIGHT} WHERE state = 'failed' AND updated_at > ? ORDER BY updated_at DESC LIMIT 200`, new Date(b.ms - 7 * 86_400_000).toISOString());
/** 「今天」的「全部再試一次」：最近一週沒做成的重新排隊；做好的那幾段不用重做。 */
export async function retryFailed(c: Ctx): Promise<string> {
  const n = await queueSpeech(c, (await failedRows(c)).map((r) => r.src), { lane: "batch", by: c.me.id });
  await audit(c, "speech.start", "speech", "", `沒做成的 ${n} 支再試一次`).run();
  return `${n} 支重新排隊了`;
}
/** 主動提醒用：最近一週沒做成的。 */
export async function failedLately(b: Base): Promise<{ k: string; label: string }[]> {
  const list = await failedRows(b);
  const all = await rowsFor(b, await b.catalog(), list.map((r) => ({ src: r.src, r })));
  return all.map((x) => ({ k: x.src, label: `${x.title}：${sayError(x.note) || "沒做成"}` }));
}

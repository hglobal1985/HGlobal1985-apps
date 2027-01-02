/**
 * 切頭尾的清單和決定（杜杜龍 2027-01-02）：AI 找到的只是草稿，他看過按「發布」才改教材的起訖，原始影片不動。
 * 發布過、說不切的，AI 永遠不可以再動；影片換過、已經在別的地方切過的，那一筆草稿就不算數。
 */
import { type SpeechLine, type TrimEdge, type TrimFound, type TrimFrom, type TrimList, type TrimPart, type TrimRow, type TrimState, type TrimTab, TRIM_LOOK, TRIM_REST, clock, isTrimWhy, saidAt, trimState } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { lessonsBySrc, srcOf } from "../speech/src.ts";
import { linesAt, linesOf } from "../speech/store.ts";
import { publish, undoPublish } from "../studio/publish.ts";
import { findTrim } from "./find.ts";

type Row = {
  lesson_id: string; src: string; state: TrimState; from_sec: number | null; to_sec: number | null; from_found: TrimFound; to_found: TrimFound; from_why: string; to_why: string;
  set_from: number | null; set_to: number | null; why: string; script: TrimFrom; sound: number; by_id: string; at: string;
};
const oneRow = (b: Base, id: string): Promise<Row | null> => row<Row>(b.db, "SELECT * FROM trims WHERE lesson_id = ?", id);
const TABS: Record<TrimTab, readonly TrimState[]> = { wait: ["draft", "ask"], done: ["done"], keep: ["none", "keep"] };
const settled = (r: Pick<Row, "state">): boolean => r.state === "done" || r.state === "keep";

/** 這一筆現在還算不算數：教材還在、影片沒換、沒有在別的地方切過。 */
function lessonOf(cat: Catalog, r: Row): Lesson | null {
  const l = cat.lessons.get(r.lesson_id);
  if (!l?.media?.seconds || srcOf(l) !== r.src) return null;
  return r.state === "done" || (l.start === null && l.end === null) ? l : null;
}
/** AI 可不可以找這一筆：影片只有這一筆教材在用（不然切了會影響別張卡）、從頭播到尾、量過多長。 */
export const canTrim = (cat: Catalog, l: Lesson): boolean => !!l.media?.seconds && !!srcOf(l) && l.start === null && l.end === null && lessonsBySrc(cat).get(srcOf(l))?.length === 1;

/** 請 AI 找一筆，存成草稿；已經決定過的不動。會用到免費 AI 額度，用完會丟 AiStopped，什麼都不會改。 */
export async function makeTrim(b: Base, l: Lesson, by: TrimFrom = "old"): Promise<TrimState | null> {
  const src = srcOf(l);
  if (!canTrim(await b.catalog(), l)) return null;
  const had = await oneRow(b, l.id);
  if (had && settled(had)) return null;
  const lines = await linesOf(b, src);
  if (!lines.length) return null;
  const long = l.media!.seconds;
  const { start, end } = await findTrim(b, lines, long, `trim:${l.id}`);
  const state = trimState(start, end, long);
  await write(b.db, [putTrim(b, { lesson: l.id, src, state, start, end, by })]);
  return state;
}
/** 存一筆草稿。剛好他同時按了發布、不切：那一筆不蓋。 */
export const putTrim = (b: Base, x: { lesson: string; src: string; state: TrimState; start: TrimEdge; end: TrimEdge; by: TrimFrom }): Stmt =>
  st(
    b.db,
    `INSERT INTO trims (lesson_id, src, state, from_sec, to_sec, from_found, to_found, from_why, to_why, script, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(lesson_id) DO UPDATE SET src = excluded.src, state = excluded.state, from_sec = excluded.from_sec, to_sec = excluded.to_sec, from_found = excluded.from_found, to_found = excluded.to_found,
       from_why = excluded.from_why, to_why = excluded.to_why, script = excluded.script, sound = 0, set_from = NULL, set_to = NULL, why = '', by_id = '', at = excluded.at WHERE state NOT IN ('done', 'keep')`,
    x.lesson, x.src, x.state, x.start.at, x.end.at, x.start.found, x.end.found, x.start.why, x.end.why, x.by, b.now,
  );

// ---------- 後台 ----------
const SIZE = 20;
/** 切點前後看多遠（秒）、各列幾句。 */
const NEAR = 60;
const SAID = { off: 2, on: 2 };
/** 沒把握的不帶進去：寧可先不切，讓他自己聽。 */
const sure = (found: TrimFound, at: number | null, none: number): number => (found === "found" && at !== null ? at : none);

async function toRows(c: Ctx, list: readonly { r: Row; l: Lesson }[]): Promise<TrimRow[]> {
  const cuts = list.map(({ r, l }) => {
    const long = l.media!.seconds;
    return r.state === "done" ? { long, from: l.start ?? 0, to: l.end ?? long } : { long, from: settled(r) ? 0 : sure(r.from_found, r.from_sec, 0), to: settled(r) ? long : sure(r.to_found, r.to_sec, long) };
  });
  // 沒把握的那一邊，給他看 AI 猜的地方前後在講什麼。
  const spots = list.map(({ r }, i) => {
    const x = cuts[i]!;
    return { start: x.from || (settled(r) ? 0 : (r.from_sec ?? 0)), end: x.to < x.long ? x.to : settled(r) ? x.long : (r.to_sec ?? x.long) };
  });
  const said = await linesAt(c, list.flatMap(({ r }, i) => [spots[i]!.start, spots[i]!.end].map((at) => ({ src: r.src, start: Math.max(0, at - NEAR), end: at + NEAR }))));
  return list.map(({ r, l }, i): TrimRow => {
    const no = l.course.nos.get(l.id);
    const x = cuts[i]!;
    const part = (side: "start" | "end"): TrimPart => ({
      ...(side === "start" ? { found: r.from_found, at: r.from_sec, why: r.from_why } : { found: r.to_found, at: r.to_sec, why: r.to_why }),
      said: saidAt(side, said[i * 2 + (side === "start" ? 0 : 1)]!, spots[i]![side], SAID.off, SAID.on),
    });
    return {
      id: r.lesson_id, title: l.title === l.course.title ? l.title : `${l.course.title}：${l.title}`, path: `${l.course.path}${no ? `?${no}` : ""}`, media: { ...l.media!, title: l.title, dead: l.media!.dead ? "打不開了" : null },
      ...x, state: r.state, start: part("start"), end: part("end"), by: r.script, sound: r.sound === 1, at: r.at,
    };
  });
}
export async function listTrims(c: Ctx): Promise<TrimList> {
  const want = c.q("state") ?? "";
  const tab: TrimTab = Object.hasOwn(TABS, want) ? (want as TrimTab) : "wait";
  const [at = "", id = ""] = (c.q("after") ?? "").split("|");
  const [cat, rules, list, waits] = await Promise.all([
    c.catalog(),
    c.settings("trims"),
    rows<Row>(c.db, "SELECT * FROM trims WHERE state IN (SELECT value FROM json_each(?)) AND (at, lesson_id) < (?, ?) ORDER BY at DESC, lesson_id DESC LIMIT ?", JSON.stringify(TABS[tab]), at || "9999", id, SIZE),
    rows<Row>(c.db, "SELECT * FROM trims WHERE state IN ('draft', 'ask')"),
  ]);
  const live = list.flatMap((r) => {
    const l = lessonOf(cat, r);
    return l ? [{ r, l }] : [];
  });
  const last = list[list.length - 1];
  return { items: await toRows(c, live), next: list.length === SIZE && last ? `${last.at}|${last.lesson_id}` : null, waiting: waits.filter((r) => lessonOf(cat, r)).length, pad: rules.pad };
}
async function here(c: Ctx): Promise<{ r: Row; l: Lesson }> {
  const [r, cat] = await Promise.all([oneRow(c, c.params["lesson"]!), c.catalog()]);
  if (!r) return notFound("這一筆");
  return { r, l: lessonOf(cat, r) ?? fail(409, "changed", "這支影片剛剛換過、或已經在別的地方切過了，這一筆不用再看") };
}
/** 調整的時候看的字：第幾秒到第幾秒，一次最多十五分鐘。 */
export async function trimLines(c: Ctx): Promise<{ lines: SpeechLine[] }> {
  const { r, l } = await here(c);
  const from = Math.min(Math.max(0, Number(c.q("from")) || 0), l.media!.seconds);
  return { lines: await linesOf(c, r.src, { start: from, end: Math.min(from + TRIM_LOOK, Math.max(from + 1, Number(c.q("to")) || from + 300)) }) };
}

type Kept = Pick<Row, "state" | "set_from" | "set_to" | "why" | "by_id" | "at">;
type Back = { lesson: string; now: TrimState; was: Kept; publish?: { course: string; ver: number } };
const setRow = (c: Ctx, id: string, x: Kept): Stmt => st(c.db, "UPDATE trims SET state = ?, set_from = ?, set_to = ?, why = ?, by_id = ?, at = ? WHERE lesson_id = ?", x.state, x.set_from, x.set_to, x.why, x.by_id, x.at, id);
const tenth = (v: unknown): number => Math.round(Number(v) * 10) / 10;

/** 改教材的起訖、記下決定、留一筆復原：發布、不切都走這裡。 */
async function decide(c: Ctx, r: Row, l: Lesson, next: Kept, label: string, note: string): Promise<{ undo: UndoInfo }> {
  const [start, end] = [next.set_from, next.set_to];
  const was: Kept = { state: r.state, set_from: r.set_from, set_to: r.set_to, why: r.why, by_id: r.by_id, at: r.at };
  const save = setRow(c, l.id, next);
  let back: Back = { lesson: l.id, now: next.state, was };
  let saved = false;
  if (l.start !== start || l.end !== end) {
    const { done } = await publish(
      c,
      [{ id: l.course.id, as: "server", quiet: true, note, make: (cur) => {
        const had = cur!.doc.lessons[l.id];
        // 這中間有人換了影片、或自己切過：不可以蓋掉。
        if (!had || had.media !== l.media!.id || had.start !== l.start || had.end !== l.end) return fail(409, "changed", "這支影片剛剛被改過，已幫你載入最新內容");
        return { doc: { ...cur!.doc, lessons: { ...cur!.doc.lessons, [l.id]: { ...had, start, end } } } };
      } }],
      label,
      [save],
    );
    saved = done[0]!.changed;
    if (saved) back = { ...back, publish: { course: done[0]!.id, ver: done[0]!.ver } };
  }
  const { stmt, undo } = undoable(c, "trims.set", label, back);
  await write(c.db, [saved ? null : save, stmt, audit(c, `trims.${next.state}`, "lesson", l.id, note)]);
  return { undo };
}
/** 發布：from、to 是影片原始的秒數，0 和影片長度＝那一邊不切。 */
export async function cutTrim(c: Ctx): Promise<{ undo: UndoInfo }> {
  const b = await c.body<{ from?: unknown; to?: unknown; why?: unknown }>();
  const { r, l } = await here(c);
  const long = l.media!.seconds;
  const [from, to] = [tenth(b.from), tenth(b.to)];
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > long + 1 || to - from < TRIM_REST) return fail(400, "range", "開始要在結束前面，而且至少要留一分鐘");
  const [start, end] = [from > 0 ? from : null, to < long ? to : null];
  if (start === null && end === null) return fail(400, "whole", "頭尾都沒有切，請按「不切」");
  const note = `切頭尾：${start === null ? "開頭不切" : `從 ${clock(start)} 開始`}、${end === null ? "結尾不切" : `到 ${clock(end)}`}`;
  return decide(c, r, l, { state: "done", set_from: start, set_to: end, why: isTrimWhy(b.why) ? b.why : "", by_id: c.me.id, at: c.now }, "已切好頭尾", note);
}
/** 不切；已經發布過的會放回整支影片。 */
export async function keepTrim(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { r, l } = await here(c);
  return decide(c, r, l, { state: "keep", set_from: null, set_to: null, why: "", by_id: c.me.id, at: c.now }, r.state === "done" ? "已放回整支影片" : "這支不切", "切頭尾：整支都播");
}
export async function undoTrim(c: Ctx, d: Back): Promise<void> {
  const r = await oneRow(c, d.lesson);
  if (r && r.state !== d.now) return fail(409, "changed", "這中間又改過一次，不能直接復原");
  if (d.publish) await undoPublish(c, { list: [d.publish] });
  await write(c.db, [setRow(c, d.lesson, d.was)]);
}

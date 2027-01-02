/** 逐字稿的存取：讀一段、存一分鐘、哪些影片做好了。畫面、字幕、搜尋、問 AI 都從這裡讀，文字一律先套過詞庫。 */
import { type SpeechLine, type SpeechState, speechBusy } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, row, rows, st } from "../../kernel/db.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import type { Cut } from "./cut.ts";
import { fixerFor } from "./glossary.ts";
import { type Have, PART, PARTS_MAX, anyIn, coveredBy, srcOf } from "./src.ts";
import type { Fixer } from "./words.ts";

export type Row = {
  src: string;
  state: SpeechState;
  lane: "batch" | "file";
  prio: number;
  parts: number;
  have_json: string;
  stage: string;
  note: string;
  audio_key: string | null;
  mux_json: string | null;
  tries: number;
  wake_at: string;
  held_until: string;
  pay_id: string;
  by_id: string;
  raw_view: number;
  redo_at: string;
  polish_micro: number;
  summary: string;
  created_at: string;
  updated_at: string;
  done_at: string | null;
};
export const rowOf = (b: Base, src: string): Promise<Row | null> => row<Row>(b.db, "SELECT * FROM transcripts WHERE src = ?", src);
/** 給人看的狀態：YouTube 影片還沒拿到聲音的寫「等聲音」，不是 AI 卡住了。 */
export const stateOf = (r: Pick<Row, "src" | "state" | "audio_key"> | null | undefined, sounds: ReadonlyMap<string, string>): SpeechState =>
  !r ? "none" : speechBusy(r.state) && r.src.startsWith("yt:") && !r.audio_key && !sounds.has(r.src.slice(3)) ? "sound" : r.state;
export const haveOf = (r: Pick<Row, "have_json"> | null): Have => parse<Have>(r?.have_json ?? null, []);

/** 一分鐘的幾句話 → 影片原始的秒數；詞庫只在這裡換字，存的還是原本的。 */
const place = (part: number, cuts: readonly Cut[], fix: Fixer): SpeechLine[] => cuts.map(([a, b, t]) => [Math.round((part * PART + a) * 100) / 100, Math.round((part * PART + b) * 100) / 100, fix(t), part]);
export type Part = { part: number; lines: Cut[] };
/** 存著的字（還沒套詞庫）。raw＝一定要剛聽寫出來的樣子；沒指定就看後台選了給大家看哪一種。 */
export async function partsOf(b: Base, src: string, from = 0, to = PARTS_MAX, raw?: boolean): Promise<Part[]> {
  const want = raw === undefined ? "(SELECT raw_view FROM transcripts WHERE src = ?1)" : raw ? "1" : "0";
  const list = await rows<{ part: number; j: string }>(b.db, `SELECT part, CASE WHEN ${want} = 1 THEN COALESCE(raw_json, lines_json) ELSE lines_json END AS j FROM transcript_parts WHERE src = ?1 AND part BETWEEN ?2 AND ?3 ORDER BY part`, src, from, to);
  return list.map((r) => ({ part: r.part, lines: parse<Cut[]>(r.j, []) }));
}
/** 一段影片講了什麼；start、end 是影片原始的秒數。 */
export async function linesOf(b: Base, src: string, o: { start?: number | null; end?: number | null; fix?: Fixer; raw?: boolean } = {}): Promise<SpeechLine[]> {
  if (!src) return [];
  const [start, end] = [o.start ?? 0, o.end ?? null];
  const [list, fix] = await Promise.all([partsOf(b, src, Math.floor(start / PART), end === null ? PARTS_MAX : Math.max(0, Math.ceil(end / PART) - 1), o.raw), o.fix ?? fixerFor(b)]);
  return list.flatMap((p) => place(p.part, p.lines, fix)).filter((x) => x[1] > start && (end === null || x[0] < end));
}
/** 一筆教材的逐字稿：只有它播的那一段。 */
export const lessonLines = (b: Base, l: Lesson): Promise<SpeechLine[]> => linesOf(b, srcOf(l), { start: l.start, end: l.end });

/** 一次讀很多筆（問 AI 用）：順序和給的一樣，每一筆只有它播的那一段。 */
export const linesOfMany = (b: Base, lessons: readonly Lesson[]): Promise<SpeechLine[][]> => linesAt(b, lessons.map((l) => ({ src: srcOf(l), start: l.start, end: l.end })));
/** 好幾支影片各讀一小段，一趟讀完。 */
export async function linesAt(b: Base, list: readonly { src: string; start: number | null; end: number | null }[]): Promise<SpeechLine[][]> {
  const want = list.map((l) => [l.src, Math.floor((l.start ?? 0) / PART), l.end === null ? PARTS_MAX : Math.max(0, Math.ceil(l.end / PART) - 1)]);
  const [got, fix] = await Promise.all([
    rows<{ i: number; part: number; j: string }>(
      b.db,
      `SELECT w.key AS i, p.part, CASE WHEN t.raw_view = 1 THEN COALESCE(p.raw_json, p.lines_json) ELSE p.lines_json END AS j
       FROM json_each(?) w JOIN transcripts t ON t.src = json_extract(w.value, '$[0]')
       JOIN transcript_parts p ON p.src = t.src AND p.part BETWEEN json_extract(w.value, '$[1]') AND json_extract(w.value, '$[2]') ORDER BY w.key, p.part`,
      JSON.stringify(want),
    ),
    fixerFor(b),
  ]);
  const out: SpeechLine[][] = list.map(() => []);
  for (const r of got) {
    const l = list[r.i]!;
    out[r.i]!.push(...place(r.part, parse<Cut[]>(r.j, []), fix).filter((x) => x[1] > (l.start ?? 0) && (l.end === null || x[0] < l.end)));
  }
  return out;
}

/** 哪些影片有逐字稿、有哪幾分鐘。做好、刪掉一支就換新（bump speech），平常在記憶體裡，不花資料庫。 */
export const readySet = async (b: Base): Promise<Map<string, Have>> => {
  const list = await b.snapshot("speech-ready", ["speech"], () => rows<{ src: string; have_json: string }>(b.db, "SELECT src, have_json FROM transcripts WHERE have_json <> '[]'"));
  const had = readyMaps.get(list);
  if (had) return had;
  const map = new Map(list.map((r) => [r.src, parse<Have>(r.have_json, [])]));
  readyMaps.set(list, map);
  return map;
};
const readyMaps = new WeakMap<object, Map<string, Have>>();
/** 這一筆有沒有字可以看（有一部分就算）。 */
export const hasText = (ready: Map<string, Have>, l: Lesson): boolean => anyIn(ready.get(srcOf(l)) ?? [], l.start, l.end);
/** 整段都轉好了：問 AI 講師只讀這種，才不會只聽到一半就回答。 */
export const isWhole = (ready: Map<string, Have>, l: Lesson): boolean => coveredBy(ready.get(srcOf(l)) ?? [], l);
export const readyLessons = async (b: Base, cat: Catalog): Promise<Lesson[]> => {
  const ready = await readySet(b);
  return [...cat.lessons.values()].filter((l) => isWhole(ready, l));
};

/** 存一分鐘。raw＝剛聽寫出來的樣子（和 lines 不一樣才給）。這份逐字稿剛被刪掉就不存，免得留下沒有主人的字。 */
export const savePart = (b: Base, src: string, part: number, lines: readonly Cut[], raw: readonly Cut[] | null = null): Stmt =>
  st(
    b.db,
    `INSERT INTO transcript_parts (src, part, lines_json, raw_json, polished_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM transcripts WHERE src = ?1)
     ON CONFLICT(src, part) DO UPDATE SET lines_json = excluded.lines_json, raw_json = excluded.raw_json, polished_at = excluded.polished_at, edited_at = NULL, find_id = 0`,
    src, part, JSON.stringify(lines), raw && JSON.stringify(raw), raw ? new Date().toISOString() : null,
  );

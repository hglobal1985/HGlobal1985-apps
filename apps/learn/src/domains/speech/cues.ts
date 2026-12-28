/**
 * 影片上的字幕：看得到影片的人就看得到，和「誰看得到逐字稿」（readers.ts）是兩回事。
 * 有逐字稿就有字幕、打開影片時一律開著（杜杜龍 2026-12-28）；後台「逐字稿設定」可以整個關掉。乾淨世界的影片用它自己的字幕。
 */
import { type Cue, cueText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import type { Lesson } from "../catalog/types.ts";
import { type FileRow, filesOf, refOf } from "../locker/rows.ts";
import { mayEdit, mustSee } from "../locker/see.ts";
import { gjCaptionFile, gjPage, parseVtt } from "../media/ganjing.ts";
import { fixerFor } from "./glossary.ts";
import { anyIn, srcOf, srcOfFile } from "./src.ts";
import { linesOf, readySet } from "./store.ts";
import type { Fixer } from "./words.ts";

type Range = { start: number | null; end: number | null };
const WHOLE: Range = { start: null, end: null };

/** 這一段有沒有字幕可以拿（有才出現字幕按鈕）。 */
async function has(b: Base, src: string, { start, end }: Range): Promise<boolean> {
  if (!src) return false;
  const [set, ready] = await Promise.all([b.settings("speech"), readySet(b)]);
  return set.cc && anyIn(ready.get(src) ?? [], start, end);
}
async function cuesOf(b: Base, src: string, r: Range, fix?: Fixer): Promise<Cue[]> {
  if (!src || !(await b.settings("speech")).cc) return [];
  return (await linesOf(b, src, { ...r, ...(fix ? { fix } : {}) })).flatMap(([s, e, t]) => (cueText(t) ? [{ s, e, t: cueText(t) }] : []));
}
async function fromGj(c: Ctx, ref: string): Promise<Cue[]> {
  const k = `gjcue:${ref}`;
  const had = c.mem.note<Cue[]>(k);
  if (had) return had;
  const url = (await gjPage(ref).catch(() => null))?.captions;
  const text = url ? await gjCaptionFile(url) : null;
  const cues = text ? parseVtt(text) : [];
  c.mem.keep(k, cues, text ? 3_600_000 : 60_000);
  return cues;
}

/** 教材；r＝只要這一段（短影音），不給就是這一筆教材的起訖。 */
export const lessonHasCues = async (b: Base, l: Lesson, r: Range = l): Promise<boolean> => l.media?.type === "gj" || has(b, srcOf(l), r);
export async function lessonCues(c: Ctx, l: Lesson, r: Range = l): Promise<Cue[]> {
  if (l.media?.type !== "gj") return cuesOf(c, srcOf(l), r);
  return (await fromGj(c, l.media.ref)).filter((x) => x.e > (r.start ?? 0) && x.s < (r.end ?? Infinity));
}

/** 雲端檔案。主人把逐字稿關起來的，字幕也只有他自己看得到。 */
export async function fileHasCues(c: Ctx, f: FileRow): Promise<boolean> {
  if (f.kind === "ganjing") return !!refOf(f);
  if (!(await has(c, srcOfFile(f), WHOLE))) return false;
  return mayEdit(c.viewer, f.owner_id) || (await row<{ shown: number }>(c.db, "SELECT shown FROM transcript_files WHERE file_id = ?", f.id))?.shown !== 0;
}
/** GET /locker/files/:id/captions：這個檔案打得開的人才拿得到。 */
export async function fileCaptions(c: Ctx): Promise<{ cues: Cue[] }> {
  const f = (await filesOf(c, [c.params["id"]!]))[0] ?? notFound("這個檔案");
  await mustSee(c, f, true);
  if (!(await fileHasCues(c, f))) return { cues: [] };
  return { cues: f.kind === "ganjing" ? await fromGj(c, refOf(f)!) : await cuesOf(c, srcOfFile(f), WHOLE, await fixerFor(c, f.owner_id)) };
}

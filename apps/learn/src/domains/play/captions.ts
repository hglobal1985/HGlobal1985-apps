/** 字幕（GET /lessons/:id/captions）：一句一句，秒數是影片原始的秒數。 */
import type { Cue } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Lesson } from "../catalog/types.ts";
import { gjCaptionFile, gjPage, parseVtt } from "../media/ganjing.ts";
import { hasText, readySet } from "../speech/store.ts";
import { lessonCues } from "../speech/view.ts";
import { openLesson } from "./page.ts";

/** 這一筆有沒有字幕可以拿（有才出現字幕按鈕）。乾淨世界的影片用它自己的字幕，其他的用逐字稿。 */
export async function hasCues(c: Ctx, l: Lesson): Promise<boolean> {
  if (l.media?.type === "gj") return true;
  const [set, ready] = await Promise.all([c.settings("speech"), readySet(c)]);
  return set.cc && hasText(ready, l);
}

export async function captions(c: Ctx): Promise<{ cues: Cue[] }> {
  const l = openLesson(await c.catalog(), await c.gate(), c.params["id"]!);
  return { cues: l.media?.type === "gj" ? await fromGj(c, l.media.ref) : await lessonCues(c, l) };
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

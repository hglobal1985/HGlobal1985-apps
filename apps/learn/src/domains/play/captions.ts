/** 字幕（GET /lessons/:id/captions）：一句一句，秒數是影片原始的秒數。 */
import type { Cue } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Lesson } from "../catalog/types.ts";
import { gjCaptionFile, gjPage, parseVtt } from "../media/ganjing.ts";
import { openLesson } from "./page.ts";

/** 這一筆有沒有字幕可以拿（有才出現字幕按鈕）。乾淨世界的影片用它自己的字幕，不另外做逐字稿。 */
export const hasCues = (l: Lesson): boolean => l.media?.type === "gj";

export async function captions(c: Ctx): Promise<{ cues: Cue[] }> {
  const l = openLesson(await c.catalog(), await c.gate(), c.params["id"]!);
  return { cues: l.media?.type === "gj" ? await fromGj(c, l.media.ref) : [] };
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

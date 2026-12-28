/** 字幕（GET /lessons/:id/captions）：一句一句，秒數是影片原始的秒數。 */
import type { Cue } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { lessonCues } from "../speech/cues.ts";
import { openLesson } from "./page.ts";

export const captions = async (c: Ctx): Promise<{ cues: Cue[] }> => ({ cues: await lessonCues(c, openLesson(await c.catalog(), await c.gate(), c.params["id"]!)) });

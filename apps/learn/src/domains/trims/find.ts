/** 請 AI 從逐字稿找正式內容的開頭和結尾。只送頭尾各一段，中間不送；沒找到才再往裡面看一段。 */
import { type SpeechLine, type TrimEdge, type TrimRules, type TrimSay, type TrimSide, TRIM_SCHEMA, cutAt, isBusy, lookFurther, readTrim, saysIn, trimPrompt, trimSays, trimSystem, trimWindows } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { ask, jsonIn } from "../ai/ask.ts";

/** 號碼加一句理由，用不了多少字。 */
const ANSWER = 200;

export async function findSide(b: Base, side: TrimSide, says: readonly TrimSay[], long: number, r: TrimRules, item: string): Promise<TrimEdge> {
  const windows = trimWindows(side, long, r);
  let best: TrimEdge = { found: "away", at: null, why: "逐字稿裡沒有講到" };
  for (const [i, [from, to]] of windows.entries()) {
    const part = saysIn(says, from, to);
    if (!part.length) continue;
    const hit = readTrim(jsonIn(await ask(b, { job: "trim", system: trimSystem(side), prompt: trimPrompt(part), maxTokens: ANSWER, item: `${item}:${side}`, share: r.share, schema: TRIM_SCHEMA })), part);
    // 再往裡面看也沒有：留著前一次「可能是這裡」的，不要蓋成沒找到。
    if (i && hit.found === "away" && best.at !== null) break;
    const at = hit.n ? cutAt(side, says, hit.n, long, r) : null;
    best = at !== null && isBusy(side, says, at, long) ? { found: "unsure", at, why: `${hit.why}（切掉的地方一直有人在講話，請聽一下）` } : { found: hit.found, at, why: hit.why };
    if (!lookFurther(side, hit, part, i < windows.length - 1)) break;
  }
  return best;
}
/** 兩邊一起找。丟 AiStopped＝今天的免費額度用完，什麼都沒有改。 */
export async function findTrim(b: Base, lines: readonly SpeechLine[], long: number, item: string): Promise<{ start: TrimEdge; end: TrimEdge }> {
  const [r, says] = [await b.settings("trims"), trimSays(lines)];
  const start = await findSide(b, "start", says, long, r, item);
  return { start, end: await findSide(b, "end", says, long, r, item) };
}

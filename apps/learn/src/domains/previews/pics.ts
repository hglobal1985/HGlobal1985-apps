/** 文件裡的插圖、掃描的頁面：請 AI 把圖上的字讀出來（跟著後台「AI 中心」的模式）。同一張圖全站只讀一次，額度用完就停、隔天再讀。 */
import { rows, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { ask } from "../ai/ask.ts";
import { AiStopped, hasRoom } from "../ai/gate.ts";
import { forAi } from "../ai/pictures.ts";
import { cleanText } from "../ai/reading.ts";
import { readTwice } from "../media/thumbs.ts";
import { picKey } from "./read.ts";

const PROMPT = "你是文字辨識（OCR）工具。請把這張圖片裡「看得到的文字」逐字抄寫出來（投影片、表格、產品包裝、標語…），中文為主，由上到下、由左到右，換行用 \\n。嚴格規定：只寫圖片上實際出現的文字，不要描述畫面、不要解釋、不要自己補字；完全沒有文字就只回「無」。";
/** 今天的免費額度最多用到幾 %：留一些給問問題、轉逐字稿。 */
const SHARE = 70;
const TRIES = 3;
const BATCH = 10;
const MAX_CHARS = 3000;

/** AI 回「沒有文字」之類的，或一直重複同一句的，都當作沒有字。 */
export function picText(raw: string): string {
  if (/^["「]?(無|沒有|没有|none|n\/a|no text|無文字|沒有文字|圖片中沒有文字)["」]?[。.!！\s]*$/i.test(raw.trim())) return "";
  const text = cleanText(raw).slice(0, MAX_CHARS);
  return raw.length > 200 && text.length < raw.length * 0.15 && text.length < 40 ? "" : text;
}
export type Did = { done: number; bad: number; /** 還有沒做的。 */ more: boolean; /** 為什麼先停下來。 */ why: string };

export async function readPics(j: Job): Promise<Did> {
  const out: Did = { done: 0, bad: 0, more: false, why: "" };
  if (!(await j.settings("docs")).pics) return out;
  const list = await rows<{ pic: string; tries: number }>(j.db, "SELECT pic, tries FROM pic_texts WHERE state = 'queued' ORDER BY tries, at LIMIT ?", BATCH);
  for (const r of list) {
    if (j.left() < 60_000) return { ...out, more: true };
    if (!(await hasRoom(j, SHARE))) return { ...out, why: "今天的 AI 額度留給別的功能，明天再讀插圖" };
    await j.guard();
    const o = await readTwice(j.env, picKey(r.pic));
    let text: string | null = null;
    try {
      if (o) text = picText(await ask(j, { job: "photoText", prompt: PROMPT, maxTokens: 600, images: [await forAi(j, await o.arrayBuffer(), "image/jpeg", 1600)], share: SHARE }));
    } catch (e) {
      if (e instanceof AiStopped) return { ...out, why: e.message };
      logError(j, "previews.pics", e);
    }
    const [ok, last] = [text !== null, !o || r.tries + 1 >= TRIES];
    await write(j.db, [
      st(j.db, "UPDATE pic_texts SET state = ?, text = ?, tries = tries + 1, at = ? WHERE pic = ?", ok ? "done" : last ? "failed" : "queued", text ?? "", j.now, r.pic),
      // 用到這張圖的那幾頁，重新放進搜尋。
      text ? st(j.db, "UPDATE preview_pages SET find_id = 0 WHERE (hash, page) IN (SELECT hash, page FROM preview_pics WHERE pic = ?)", r.pic) : null,
    ]);
    if (ok || last) await j.env.MEDIA.delete(picKey(r.pic));
    out[ok ? "done" : "bad"]++;
  }
  return { ...out, more: list.length === BATCH && out.done > 0 };
}

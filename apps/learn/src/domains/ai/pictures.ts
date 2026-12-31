/**
 * 請 AI 看圖：海報和照片都讀上面的字、活動日期、場景和行為的關鍵字；海報另外照欄位整理。
 * 排隊的圖在 albums/texts.ts；每 10 分鐘讀幾張，今天的額度用完就停，明天接著讀，不算失敗。
 */
import type { Base } from "../../kernel/base.ts";
import type { Job } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { type ImageRead, type ImageToRead, imageReadFailed, imagesToRead, saveImageRead } from "../albums/texts.ts";
import { makeJpeg, readTwice } from "../media/thumbs.ts";
import { ask } from "./ask.ts";
import type { Image } from "./claude.ts";
import { AiStopped } from "./gate.ts";
import { FIELDS_SYSTEM, PHOTO_PROMPT, POSTER_PROMPT, fieldsPrompt, readFieldsReply, readPhotoReply, readPosterReply } from "./reading.ts";

/** 給 AI 看的圖：縮小、一律 JPEG（省額度，有些格式它看不懂）。 */
export async function forAi(b: Base, data: ArrayBuffer, type: string, width: number): Promise<Image> {
  if (/^image\/(jpeg|png)$/.test(type) && data.byteLength <= 1024 * 1024) return { bytes: new Uint8Array(data), type };
  return { bytes: new Uint8Array(await makeJpeg(b.env, data, width)), type: "image/jpeg" };
}
/** 讀一張海報。整理欄位那一步沒成功也沒關係，字和日期先留下來；以前整理過的（sorted）不再花一次。 */
export async function readPoster(b: Base, image: Image, uploaded: Date, sorted = false): Promise<ImageRead> {
  const { text, on, scene } = readPosterReply(await ask(b, { job: "poster", prompt: POSTER_PROMPT, maxTokens: 1500, images: [image] }), uploaded);
  if (!text || sorted) return { text, on, scene };
  return { text, on, scene, ...((await posterFields(b, text).catch(() => null)) ?? {}) };
}
/** 海報上的字照後台設定的欄位分好；看不懂它的回答是 null。 */
export async function posterFields(b: Base, text: string, share = 100): Promise<ReturnType<typeof readFieldsReply>> {
  const { list } = await b.settings("posterFields");
  return readFieldsReply(await ask(b, { job: "posterFields", system: FIELDS_SYSTEM, prompt: fieldsPrompt(text, list), maxTokens: 1500, share }), list);
}
export const readPhoto = async (b: Base, image: Image, uploaded: Date): Promise<ImageRead> => readPhotoReply(await ask(b, { job: "photoScene", prompt: PHOTO_PROMPT, maxTokens: 900, images: [image] }), uploaded);

async function readOne(b: Base, x: ImageToRead): Promise<void> {
  const obj = await readTwice(b.env, x.image);
  if (!obj) throw new Error("找不到這張圖");
  const image = await forAi(b, await obj.arrayBuffer(), obj.httpMetadata?.contentType ?? "image/jpeg", x.kind === "poster" ? 1600 : 1024);
  const at = obj.uploaded ?? new Date(b.ms);
  await saveImageRead(b, x.image, x.kind === "poster" ? await readPoster(b, image, at, x.sorted === 1) : await readPhoto(b, image, at));
}
export async function readImages(j: Job, max = 6): Promise<{ note: string }> {
  let n = 0;
  for (const x of await imagesToRead(j, max)) {
    if (j.left() < 60_000) break;
    try {
      await readOne(j, x);
      n++;
    } catch (e) {
      if (e instanceof AiStopped) return { note: `讀了 ${n} 張；${e.message}` };
      await imageReadFailed(j, x.image, (e as Error)?.message ?? String(e));
      logError(j, "ai.pictures", e);
    }
  }
  return { note: n ? `讀了 ${n} 張` : "" };
}

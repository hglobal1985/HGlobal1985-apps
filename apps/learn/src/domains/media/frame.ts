/** 影片裡某一秒的畫面（JPEG）。影片處理服務只收 100 MB、10 分鐘以內的。 */
import type { Env } from "../../kernel/env.ts";

export const FRAME_BYTES = 100 * 1024 * 1024;
export const FRAME_SEC = 600;
/** 服務不收、檔案不見了回 null；抓不到丟錯誤。 */
export async function frameAt(env: Env, key: string, sec: number, width = 1080): Promise<ArrayBuffer | null> {
  const obj = env.VIDEO ? await env.MEDIA.get(key) : null;
  if (!obj || obj.size > FRAME_BYTES) return void (await obj?.body.cancel().catch(() => undefined)), null;
  const res = await env.VIDEO!.input(obj.body as ReadableStream<Uint8Array>).transform({ width, fit: "scale-down" }).output({ mode: "frame", time: `${sec}s`, format: "jpg" }).response();
  if (!res.ok) throw new Error(`影片抓不到畫面（${res.status}）`);
  return res.arrayBuffer();
}

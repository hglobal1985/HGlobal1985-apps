/** 背景音樂：後台自己上傳的音樂檔。內容就是檔案本身，放好以後回鑰匙；真的加進清單要等後台按「發布」。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, randomText } from "../../kernel/http.ts";
import { MUSIC_MB } from "../../shared.ts";

const TYPE = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", wav: "audio/wav" } as const;
/** 看檔案開頭幾個位元組認是哪一種，不看副檔名（改過名字的才不會放進來播不出來）。 */
export function soundType(b: Uint8Array): keyof typeof TYPE | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (text(0, 3) === "ID3") return "mp3";
  if (text(4, 8) === "ftyp") return "m4a";
  if (text(0, 4) === "OggS") return "ogg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WAVE") return "wav";
  if (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0) return "aac";
  return b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 ? "mp3" : null;
}
export async function uploadMusic(c: Ctx): Promise<{ key: string }> {
  const data = await c.req.arrayBuffer();
  if (!data.byteLength) return fail(400, "empty", "沒有收到檔案，請再選一次");
  if (data.byteLength > MUSIC_MB * 1024 * 1024) return fail(413, "too_big", `檔案太大了，請選 ${MUSIC_MB} MB 以內的`);
  const type = soundType(new Uint8Array(data, 0, Math.min(16, data.byteLength)));
  if (!type) return fail(400, "not_sound", "這個檔案不是可以播的音樂，請選 MP3 或 M4A");
  const key = `clip/music/${Date.now().toString(36)}${randomText(8)}.${type}`;
  await c.env.MEDIA.put(key, data, { httpMetadata: { contentType: TYPE[type] } });
  return { key };
}

/**
 * YouTube 聲音壓小的那一份（杜杜龍 2027-01-02 定案：Opus、單聲道、24 kHz、32 kbps，放在 MP4 裡）：聽課模式、縮小時改播聲音、存到手機用這一份，轉文字照舊用原本的。
 * 在杜杜龍的 Mac 上壓（apps/learn/scripts/mac-opus.mjs），壓好直接放進檔案桶的 yt-audio/s/；這裡每十分鐘看一次有沒有新的，記下來才會開始用。
 */
import type { Base } from "../../kernel/base.ts";
import { rows, row, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { bump } from "../../kernel/versions.ts";

export const SMALL = "yt-audio/s/";
const NAME = /^yt-audio\/s\/([\w-]{6,20})\.m4a$/;
/** 一次最多記幾支（資料庫一批的上限以內）。 */
const BATCH = 50;

/** 哪些影片有壓小的（影片編號 → 檔案）。 */
export async function smallFiles(b: Base): Promise<ReadonlyMap<string, string>> {
  const list = await b.snapshot("yt-small", ["speech"], () => rows<{ video: string; audio_key: string }>(b.db, "SELECT video, audio_key FROM yt_small"));
  let map = maps.get(list);
  if (!map) maps.set(list, (map = new Map(list.map((r) => [r.video, r.audio_key]))));
  return map;
}
const maps = new WeakMap<object, ReadonlyMap<string, string>>();

/** 每十分鐘：Mac 放上來的新檔記下來。全部都壓好了就不用看。 */
export async function tickSmall(j: Job): Promise<{ note: string }> {
  const left = (await row<{ n: number }>(j.db, "SELECT COUNT(*) AS n FROM yt_audio WHERE video NOT IN (SELECT video FROM yt_small)"))?.n ?? 0;
  if (!left) return { note: "都壓好了" };
  const had = new Set((await rows<{ video: string }>(j.db, "SELECT video FROM yt_small")).map((r) => r.video));
  const fresh: { video: string; key: string; bytes: number }[] = [];
  let cursor: string | undefined;
  do {
    const page = await j.env.MEDIA.list({ prefix: SMALL, limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects) {
      const video = NAME.exec(o.key)?.[1];
      if (video && o.size > 0 && !had.has(video)) fresh.push({ video, key: o.key, bytes: o.size });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const now = new Date(j.ms).toISOString();
  for (let i = 0; i < fresh.length; i += BATCH) {
    await write(j.db, [...fresh.slice(i, i + BATCH).map((x) => st(j.db, "INSERT OR REPLACE INTO yt_small (video, audio_key, bytes, at) VALUES (?, ?, ?, ?)", x.video, x.key, x.bytes, now)), bump(j.db, "speech")]);
  }
  return { note: `新的 ${fresh.length} 支，還有 ${Math.max(0, left - fresh.length)} 支沒壓` };
}

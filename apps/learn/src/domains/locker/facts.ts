/** 檔案頁「資訊」分頁：有人打開才讀檔頭。照片的拍攝地點、文件的作者姓名是個人資料，不讀也不顯示。 */
import { type FileOrigin, type LockerFacts, extOfName } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, row, run } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { notFound } from "../../kernel/http.ts";
import { imageSize } from "../media/image.ts";
import { mp3Facts, officeFacts, pdfPageCm, type Sound, wavFacts, zipEntries } from "./headers.ts";
import { type Read, mp4Format, mp4Info } from "./mp4.ts";
import { type FileRow, filesOf } from "./rows.ts";
import { mustSee } from "./see.ts";

/** 從儲存空間讀檔案的一小段。 */
export const reader = (env: Env, key: string, size: number): Read => async (offset, length) => {
  const o = await env.MEDIA.get(key, { range: { offset, length: Math.min(length, Math.max(1, size - offset)) } });
  return o ? new Uint8Array(await o.arrayBuffer()) : new Uint8Array();
};
const OFFICE = /^(pptx|ppsx|potx|docx|dotx|xlsx)$/;
const MP4ISH = /^(mp4|m4v|mov|m4a|3gp|qt)$/;
/** 影片、聲音：長度、畫面大小、拍攝日期。 */
export async function playInfo(read: Read, r: Pick<FileRow, "name" | "mime" | "kind" | "bytes">): Promise<{ sec: number; width: number; height: number; on: string | null }> {
  const ext = extOfName(r.name);
  if (r.kind === "video" || MP4ISH.test(ext) || r.mime === "audio/mp4") return mp4Info(read, r.bytes);
  const got: Sound = ext === "mp3" || /^audio\/mp(eg3?|3)$/.test(r.mime) ? await mp3Facts(read, r.bytes) : ext === "wav" ? wavFacts(await read(0, 4096), r.bytes) : {};
  return { sec: got.sec ?? 0, width: 0, height: 0, on: null };
}
const charsOf = (t: string): number => [...t.replace(/\s+/g, "")].length;

async function readFacts(read: Read, r: FileRow): Promise<LockerFacts> {
  const ext = extOfName(r.name) || extOfName(r.file_key ?? "");
  if (r.kind === "image") {
    const s = r.width ? null : imageSize(await read(0, 512 * 1024));
    return s ? { width: s.width, height: s.height } : {};
  }
  if (r.kind === "video" || MP4ISH.test(ext) || r.mime === "audio/mp4") return mp4Format(read, r.bytes);
  if (ext === "mp3" || /^audio\/mp(eg3?|3)$/.test(r.mime) || ext === "wav") {
    const { sec: _sec, ...facts } = ext === "wav" ? wavFacts(await read(0, 4096), r.bytes) : await mp3Facts(read, r.bytes);
    return facts;
  }
  if (OFFICE.test(ext)) return officeFacts(read, r.bytes, ext);
  if (ext === "pdf") {
    const n = 256 * 1024;
    const pageCm = pdfPageCm([await read(0, n), ...(r.bytes > n ? [await read(Math.max(n, r.bytes - n), n)] : [])]);
    return pageCm ? { pageCm } : {};
  }
  if (ext === "zip") {
    const files = (await zipEntries(read, r.bytes))?.filter((e) => !e.name.endsWith("/") && !e.name.startsWith("__MACOSX/"));
    return files?.length ? { files: files.length, unzipped: files.reduce((n, e) => n + e.size, 0) } : {};
  }
  if ((r.mime.startsWith("text/") || /^(txt|md|csv)$/.test(ext)) && r.bytes <= 512 * 1024) {
    const t = new TextDecoder().decode(await read(0, r.bytes)).replace(/^\uFEFF/, "");
    return { chars: charsOf(t), lines: t.trimEnd().split(/\r\n|\r|\n/).length };
  }
  return {};
}

/** GET /locker/files/:id/facts：看得到這個檔案的人才給；不算一次觀看。 */
export async function facts(c: Ctx): Promise<LockerFacts> {
  const r = (await filesOf(c, [c.params["id"]!]))[0] ?? notFound("這個檔案");
  await mustSee(c, r, true);
  const more = await row<{ bytes_in: number; origin_json: string | null; tags_json: string | null }>(c.db, "SELECT bytes_in, origin_json, tags_json FROM locker_files WHERE id = ?", r.id);
  const origin = parse<FileOrigin | null>(more?.origin_json, null);
  const tags = parse<string[]>(more?.tags_json, []);
  const got = r.file_key && r.bytes ? await readFacts(reader(c.env, r.file_key, r.bytes), r).catch((e) => (console.error("讀檔案資訊：", r.id, e instanceof Error ? e.message : e), {} as LockerFacts)) : {};
  // 以前沒量到大小的照片：這次讀到就記下來。
  if (r.kind === "image" && !r.width && got.width) c.after(run(c.db, "UPDATE locker_files SET width = ?, height = ? WHERE id = ? AND width = 0", got.width, got.height ?? 0, r.id), "補照片大小");
  return {
    via: r.source, ...(r.width ? { width: r.width, height: r.height } : {}), ...((more?.bytes_in ?? 0) > r.bytes * 1.02 && r.bytes ? { bytesBefore: more!.bytes_in } : {}),
    ...got, ...(r.taken_on ? { takenOn: r.taken_on } : {}), ...(r.happened_on ? { happenedOn: r.happened_on } : {}), ...(origin ? { origin } : {}), ...(tags.length ? { tags } : {}),
  };
}

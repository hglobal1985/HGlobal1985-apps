/**
 * 存進來以後在背景補的：照片壓小、影片長度和縮圖、連結的標題和預覽圖、照片上印的日期。
 * locker_files.todo 一個字一樣（save.ts 的 Todo）；做好就拿掉，最多試三次，補不到就算了，檔案照樣能看。
 */
import { publicUrl, pageInfo } from "../../kernel/webpage.ts";
import { type SqlValue, httpsUrl, kindOfUrl, videoLink, watchUrl } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, write } from "../../kernel/db.ts";
import { HttpError, randomText } from "../../kernel/http.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { AiStopped, hasRoom } from "../ai/gate.ts";
import { putBlob, setThumb } from "../files/blobs.ts";
import { imageSize } from "../media/image.ts";
import { Shooter } from "../media/shots.ts";
import { dropFiles } from "../media/store.ts";
import { MAX_BYTES, readTwice } from "../media/thumbs.ts";
import { findVideo, saveMedia } from "../media/videos.ts";
import { exifDate } from "./exif.ts";
import { playInfo, reader } from "./facts.ts";
import { PRESS_MAX, pressPhoto, smallPic } from "./press.ts";
import { type Todo, linkTitle, sameUrl } from "./save.ts";
import { stampOf } from "./stamp.ts";

const TRIES = 3;
const BATCH = 30;
/** 影片處理服務收得下的大小、長度。 */
const CLIP_BYTES = 100 * 1024 * 1024;
const CLIP_SEC = 600;
/** 一次最多幫幾個連結拍網頁：雲端瀏覽器照時間算錢。 */
const SHOTS = 3;

type Row = {
  id: string; owner_id: string; kind: string; name: string; file_key: string | null; hash: string | null; thumb_key: string | null; url: string | null; mime: string;
  bytes: number; seconds: number; width: number; height: number; taken_on: string | null; todo: string; tries: number; by_id: string; created_at: string; bucket_thumb: string | null;
};
/** 正在補的這一個：影片抓到的畫面留著，看日期的時候不用再抓一次。 */
type Work = Row & { frame?: ArrayBuffer | null };
type Tools = { shooter: Shooter; shots: number; /** 今天還有 AI 額度。 */ ai: boolean };
/** 測試換成假的。 */
export const camera = { page: (s: Shooter, url: string): Promise<ArrayBuffer> => s.page(url) };

const set = (b: Base, r: Work, change: Partial<Record<"file_key" | "hash" | "thumb_key" | "mime" | "bytes" | "width" | "height" | "seconds" | "taken_on" | "name" | "embed_url" | "url" | "same", SqlValue>>): Promise<number> => {
  const keys = Object.keys(change) as (keyof typeof change)[];
  // 補的這段時間主人把內容換掉了：這次補的不算，換上去的那一份自己會再排。
  const done = run(b.db, `UPDATE locker_files SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ? AND file_key IS ? AND url IS ?`, ...keys.map((k) => change[k] ?? null), r.id, r.file_key, r.url);
  Object.assign(r, change);
  return done;
};

/** 照片壓小、量大小、讀拍攝日期、做縮圖。原圖沒有別處在用就進回收桶。 */
async function press(b: Base, r: Work): Promise<void> {
  if (!r.file_key) return;
  if (r.bytes > PRESS_MAX) {
    const head = await reader(b.env, r.file_key, r.bytes)(0, 512 * 1024);
    const size = imageSize(head);
    return void (await set(b, r, { width: size?.width ?? r.width, height: size?.height ?? r.height, taken_on: r.taken_on ?? exifDate(head.slice().buffer as ArrayBuffer) }));
  }
  const data = await (await readTwice(b.env, r.file_key))?.arrayBuffer();
  if (!data) return;
  const old = r.file_key;
  const p = await pressPhoto(b, data, r.mime);
  const blob = await putBlob(b, p.data, p.type, r.by_id, p.ext);
  if (p.thumb) await setThumb(b, blob.hash, p.thumb);
  if ((await set(b, r, { file_key: blob.key, hash: blob.hash, mime: p.type, bytes: blob.bytes, width: p.width, height: p.height, taken_on: p.takenOn ?? r.taken_on })) && blob.key !== old) await dropFiles(b, [old], "replaced", r.by_id);
}
/** 影片、聲音的長度、畫面大小、拍攝日期。 */
async function measure(b: Base, r: Work): Promise<void> {
  if (!r.file_key || !r.bytes) return;
  const x = await playInfo(reader(b.env, r.file_key, r.bytes), { name: r.name, mime: r.mime, kind: r.kind as "video", bytes: r.bytes });
  await set(b, r, { seconds: r.seconds || x.sec, width: r.width || x.width, height: r.height || x.height, taken_on: r.taken_on ?? x.on });
}
/** 影片第一秒的畫面；太大、太長的服務收不下，回 null。 */
async function frameOf(b: Base, r: Work): Promise<ArrayBuffer | null> {
  if (r.frame !== undefined) return r.frame;
  if (!b.env.VIDEO || !r.file_key || r.bytes > CLIP_BYTES || r.seconds > CLIP_SEC) return (r.frame = null);
  const obj = await b.env.MEDIA.get(r.file_key);
  if (!obj) return (r.frame = null);
  const res = await b.env.VIDEO.input(obj.body as ReadableStream<Uint8Array>).transform({ width: 1080, fit: "scale-down" }).output({ mode: "frame", time: r.seconds === 1 ? "0s" : "1s", format: "jpg" }).response();
  if (!res.ok) throw new Error(`影片抓不到畫面（${res.status}）`);
  return (r.frame = await res.arrayBuffer());
}
async function thumb(b: Base, r: Work): Promise<void> {
  if (!r.hash || r.bucket_thumb) return;
  const pic = await frameOf(b, r);
  if (pic?.byteLength) await setThumb(b, r.hash, (await smallPic(b.env, pic, "image/jpeg")) ?? pic);
}
async function stamp(b: Base, r: Work): Promise<void> {
  if (r.taken_on || !r.file_key) return;
  const data = r.kind === "video" ? await frameOf(b, r) : r.bytes <= MAX_BYTES ? await (await readTwice(b.env, r.file_key))?.arrayBuffer() : null;
  if (!data?.byteLength) return;
  const day = await stampOf(b, data, Date.parse(r.created_at));
  if (day) await set(b, r, { taken_on: day });
}

/** 把外面的圖抓回來做成縮圖；抓不到、不是圖回 null。 */
export async function picFrom(b: Base, url: string | null | undefined): Promise<ArrayBuffer | null> {
  const u = publicUrl(url);
  if (!u) return null;
  const res = await net.fetch(u.toString(), { headers: { accept: "image/*" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok || !/^image\//i.test(res.headers.get("content-type") ?? "") || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return void (await res?.body?.cancel().catch(() => undefined)), null;
  const data = await res.arrayBuffer();
  return data.byteLength && data.byteLength <= MAX_BYTES ? smallPic(b.env, data, res.headers.get("content-type") ?? "").catch(() => null) : null;
}
/** 連結自己的縮圖。每次都用新的檔名：同一個檔名換內容，大家的手機還是看到舊圖。 */
async function linkPic(b: Base, r: Work, data: ArrayBuffer): Promise<void> {
  const [key, old] = [`locker/${r.owner_id.replace(/[^\w-]/g, "_")}/${r.id}-${randomText(6)}.t.jpg`, r.thumb_key];
  await b.env.MEDIA.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  if (await set(b, r, { thumb_key: key })) await dropFiles(b, [old], "replaced", r.by_id);
  else await b.env.MEDIA.delete(key);
}
/** 連結的標題、預覽圖、影片長度。主人自己取過名字的不改。 */
async function look(b: Base, r: Work, t: Tools): Promise<void> {
  const u = httpsUrl(r.url);
  if (!u) return;
  const named = r.name !== linkTitle(kindOfUrl(u), u);
  const video = videoLink(u.href) ? await findVideo(b, u.href).catch((e) => (e instanceof HttpError && e.status < 500 ? null : Promise.reject(e))) : null;
  if (video) {
    await write(b.db, [saveMedia(b, video)]);
    // 短網址換成正式的：同一支影片以後再貼一次才認得出來，也才播得出來。
    const real = watchUrl(video.type, video.ref);
    await set(b, r, { ...(named || !video.title ? {} : { name: video.title.slice(0, 120) }), seconds: r.seconds || video.seconds, ...(real && real !== r.url ? { url: real, same: sameUrl(new URL(real)) } : {}) });
    const pic = video.type === "gj" && !r.thumb_key ? await picFrom(b, video.poster) : null;
    if (pic) await linkPic(b, r, pic);
    return;
  }
  const p = await pageInfo(u);
  await set(b, r, { ...(named || !p.title ? {} : { name: p.title }), seconds: r.seconds || p.seconds, embed_url: p.embed });
  // 每一個連結都要有預覽圖：網頁自己沒給、或抓不回來的，用雲端瀏覽器拍一張。
  let pic = await picFrom(b, p.image);
  if (!pic && !r.thumb_key && b.env.BROWSER && !videoLink(u.href)) {
    if (t.shots <= 0) throw new Later();
    t.shots--;
    pic = await smallPic(b.env, await camera.page(t.shooter, u.href), "image/jpeg");
  }
  if (pic) await linkPic(b, r, pic);
}
/** 這一輪拍夠了，留給下一輪，不算失敗。 */
class Later extends Error {}

const STEPS: Record<Todo, (b: Base, r: Work, t: Tools) => Promise<void>> = { c: press, i: measure, t: thumb, p: look, d: stamp };

/** 補一個檔案；回還剩哪幾樣沒做好。 */
async function one(j: Job, r: Work, t: Tools): Promise<string> {
  let [later, bad] = ["", ""];
  for (const s of r.todo as Iterable<Todo>) {
    // 額度用完的日子，連照片都不用先拿出來。
    if (s === "d" && !t.ai && !r.taken_on) {
      later += s;
      continue;
    }
    try {
      await STEPS[s]?.(j, r, t);
    } catch (e) {
      // 今天的 AI 額度用完、這一輪拍夠了：不是失敗，之後再補。
      if (e instanceof AiStopped || e instanceof Later) later += s;
      else (bad += s), console.error("補雲端檔案的資料：", s, r.id, e instanceof Error ? e.message : e);
    }
  }
  const tries = r.tries + (bad ? 1 : 0);
  const left = later + (tries < TRIES ? bad : "");
  await run(j.db, "UPDATE locker_files SET todo = ?, tries = ? WHERE id = ? AND file_key IS ? AND url IS ?", left, left ? tries : 0, r.id, r.file_key, r.url);
  return left;
}
export async function fill(j: Job, p: { owner?: string } | null): Promise<JobOut> {
  const list = await rows<Row>(
    j.db,
    `SELECT f.id, f.owner_id, f.kind, f.name, f.file_key, f.hash, f.thumb_key, f.url, f.mime, f.bytes, f.seconds, f.width, f.height, f.taken_on, f.todo, f.tries, f.by_id, f.created_at, b.thumb_key AS bucket_thumb
     FROM locker_files f INDEXED BY locker_files_todo LEFT JOIN blobs b ON b.hash = f.hash WHERE f.todo <> '' AND f.deleted_at IS NULL AND (?1 IS NULL OR f.owner_id = ?1) ORDER BY f.created_at LIMIT ${BATCH}`,
    p?.owner ?? null,
  );
  if (!list.length) return;
  const t: Tools = { shooter: new Shooter(j.env), shots: SHOTS, ai: list.some((r) => r.todo.includes("d")) && (await hasRoom(j, 90)) };
  let done = 0;
  try {
    for (const r of list) {
      if (j.left() < 90_000) return { again: 1, note: `補好 ${done} 個，還有` };
      await j.guard();
      if (!(await one(j, r, t))) done++;
    }
  } finally {
    await t.shooter.close();
  }
  // 這一批全部做好、可能還有下一批才接著做；剩下的是要等的（額度、下一輪再拍），交給十分鐘一次的巡邏。
  return list.length === BATCH && done === BATCH ? { again: 1, note: `補好 ${done} 個，還有` } : { note: `補好 ${done} 個${done < list.length ? `，${list.length - done} 個等下一輪` : ""}` };
}
/** 每 10 分鐘：還沒補好的再補一次。 */
export async function fillLeft(b: Base): Promise<{ note: string }> {
  const n = (await row<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM locker_files WHERE todo <> '' AND deleted_at IS NULL"))?.n ?? 0;
  if (n) await enqueue(b, { kind: "locker.fill", key: "locker.fill:all", payload: {} });
  return { note: n ? `還有 ${n} 個要補` : "" };
}

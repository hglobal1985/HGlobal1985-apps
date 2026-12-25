/**
 * 視頻號連結自動下載成影片（杜杜龍 2026-12-22「我若貼上視頻號的網址，自動透過繁星捕手下載成 mp4，再存回雲頻道」）。
 * - 貼上（LINE 傳來、或雲頻道「新增連結」）當下先存成連結、馬上看得到；背景請繁星捕手下載成 MP4，好了**就在同一個項目上**換成影片：
 *   編號、分享網址、留言、讚、資料夾、誰看得到都不變，也不再另外通知（同一件事只通知一次）。原本的連結留在 url，用來判斷重複。
 * - 下載不成功就維持連結，檔案頁寫明原因、可以按「重新下載」。
 * - 放在推播用的佇列（learn-push，同時處理 10 件）：learn-jobs 常被長的逐字稿佔住，影片會等很久。漏接的由每 10 分鐘的排程補。
 */
import { FM_OWNER } from "../contract/files.ts";
import { type FileOrigin, isSphUrl } from "../contract/locker.ts";
import type { D1Database, Env } from "../d1.ts";
import { isPublicHost } from "../link-title.ts";
import { parseHttpsUrl } from "../links.ts";
import { ImportError, streamToR2 } from "../material-files.ts";
import { catcherAuth, catcherInfo, catcherJob } from "./catcher.ts";
import { adoptBlob, blobRow, blobTempDir, dropSpare, releaseBlob, reviveBlob, setBlobThumb } from "./file-blobs.ts";
import { syncFileCats } from "./files.ts";
import { typeStmts } from "./item-type.ts";
import { LockerError, cleanName, lockerId, lockerThumbOf, uploadRoom } from "./locker.ts";

/** 還沒下載好之前的名稱；會員自己取了名稱就不改。 */
export const SPH_NAME = "視頻號影片";
const MAX_TRIES = 3;
/** 做到一半斷掉（更新網站、超過時間）的，過這麼久當成沒做過。 */
const STALE_MIN = 15;
const THUMB_MAX = 8 * 1024 * 1024;

let grabFetch: typeof fetch = (...a) => fetch(...a);
let grabSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 測試用。 */
export const setGrabFetch = (f: typeof fetch | null) => void ((grabFetch = f ?? ((...a) => fetch(...a))), (grabSleep = f ? async () => undefined : (ms) => new Promise<void>((r) => setTimeout(r, ms))));

/**
 * 視頻號的說明文字 → 檔名（杜杜龍 2026-12-22：優先用《》裡的字當標題，找不到就用第一句）。
 * 有好幾個《》時，自己獨立一行的那個才是標題（句子中間的可能只是提到書名、法規名）。最多 60 個字。
 */
export function sphTitle(text: string): string {
  const clean = (t: string) => [...cleanName(t.replace(/\?/g, "？").replace(/:/g, "：").replace(/[\\/*"<>|]/g, " "))].slice(0, 60).join("").trim();
  const book = clean((/^[^\S\n]*《([^《》\n]+)》[^\S\n]*$/m.exec(text) ?? /《([^《》]+)》/.exec(text))?.[1] ?? "");
  if (book) return book;
  const line = text.replace(/[#＃][^\s#＃]+/g, " ").split(/\r?\n/).map((x) => x.trim()).find((x) => /[\p{L}\p{N}]/u.test(x)) ?? "";
  return clean((/^.*?[。！？!?]+/.exec(line)?.[0] ?? line).replace(/。+$/, ""));
}
/** 第一版的自動取名（整段說明擠在一起、切 60 字）：補資料時用來認出「不是會員自己取的名稱」。 */
const oldTitle = (title: string) => [...cleanName(title.split(/[#＃]/)[0]!.replace(/\s+/g, " ").replace(/[\\/:*?"<>|]/g, " "))].slice(0, 60).join("").trim();
/** 搜尋得到說明、作者（body＝全站搜尋用的文字）。 */
const searchText = (o: FileOrigin) => [o.caption, o.author].filter(Boolean).join("\n");

/** 視頻號帶進來的文字一律轉成繁體中文再存（杜杜龍 2026-12-22）：說明、作者、標籤、其他欄位；網址不動。 */
export async function tradOrigin(o: FileOrigin | null): Promise<FileOrigin | null> {
  if (!o) return null;
  const { toTraditional } = await import("./tr-review.ts");
  const t = await toTraditional();
  const pair = (x: [string, string]): [string, string] => [t(x[0]), t(x[1])];
  return {
    ...o,
    ...(o.caption ? { caption: o.caption.split("\n").map(t).join("\n") } : {}),
    ...(o.author ? { author: t(o.author) } : {}),
    ...(o.tags ? { tags: [...new Set(o.tags.map(t))] } : {}),
    ...(o.counts ? { counts: o.counts.map(pair) } : {}),
    ...(o.extra ? { extra: o.extra.map(pair) } : {}),
  };
}

const MAX_TAGS = 10;
/** 標籤名稱：去掉頭尾標點、最多 40 字；沒有字的（只有表情符號）不要。 */
const cleanTag = (t: string) => t.normalize("NFKC").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").slice(0, 40);
/** 品牌「紐崔萊 Nutrilite」的中文、英文各自都算這個品牌的名字。 */
const nameParts = (name: string) => [name, ...(name.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) ?? [])].map((x) => x.trim().toLowerCase()).filter(Boolean);
/**
 * 視頻號的 #標籤 自動變成行動大學的標籤並貼在這個檔案上（杜杜龍 2026-12-22「自動把他新增行動大學的標籤」）。
 * 先對現有的品牌（中文或英文名稱剛好一樣）、再對現有的分類，都沒有才新增一個分類標籤；最多 10 個。
 * 只加不拿掉（會員自己貼的保留）。只加進標籤（file_cats），**不加進課程分類詞庫**，課程編輯的分類選單才不會塞滿。
 */
export async function tagFromOrigin(db: D1Database, id: string, tags: string[] | undefined): Promise<void> {
  const names = [...new Set((tags ?? []).map(cleanTag).filter(Boolean))].slice(0, MAX_TAGS);
  if (!names.length) return;
  const brands = (await db.prepare("SELECT id, name FROM brand_logos ORDER BY sort_order, created_at").all<{ id: string; name: string }>()).results.map((b) => ({ id: b.id, parts: nameParts(b.name) }));
  const readCats = async () => new Map((await db.prepare("SELECT id, name FROM file_cats").all<{ id: string; name: string }>()).results.map((c) => [c.name.toLowerCase(), c.id]));
  const brandOf = (n: string) => brands.find((b) => b.parts.includes(n.toLowerCase()))?.id;
  let cats = await readCats();
  const add = names.filter((n) => !brandOf(n) && !cats.has(n.toLowerCase()));
  if (add.length) {
    await syncFileCats(db, add, true);
    cats = await readCats();
  }
  const ids = [...new Set(names.map((n) => brandOf(n) ?? cats.get(n.toLowerCase())).filter((x): x is string => !!x))];
  await db.batch(ids.map((b) => db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) SELECT id, ?, created_at FROM locker_items WHERE id = ?").bind(b, id)));
}

/** 修改（或清空）摘要欄位裡的視頻號說明；搜尋用的文字一起改。不是視頻號來的影片回 false。 */
export async function editOriginCaption(db: D1Database, id: string, text: string): Promise<boolean> {
  const r = await db.prepare("SELECT src_meta FROM locker_items WHERE id = ?").bind(id).first<{ src_meta: string }>();
  const o = r?.src_meta ? (JSON.parse(r.src_meta) as FileOrigin) : null;
  if (!o?.from) return false;
  const { caption: _old, ...rest } = o;
  const next: FileOrigin = text ? { ...rest, caption: text } : rest;
  await db.prepare("UPDATE locker_items SET src_meta = ?, body = ? WHERE id = ?").bind(JSON.stringify(next), searchText(next), id).run();
  return true;
}
/** 摘要欄位要顯示的視頻號說明；沒有回空字串。 */
export async function originCaption(db: D1Database, id: string): Promise<string> {
  const r = await db.prepare("SELECT json_extract(src_meta, '$.caption') AS c FROM locker_items WHERE id = ? AND src_meta != ''").bind(id).first<{ c: string | null }>();
  return r?.c ?? "";
}

/** 資訊分頁要顯示的原始資料。以前下載的、當時沒讀到的，第一次打開「資訊」時補讀一次（讀不到就記下來，不再重試）。 */
export async function originFor(env: Env, db: D1Database, id: string): Promise<FileOrigin | undefined> {
  const r = await db.prepare("SELECT name, url, grab, src_meta FROM locker_items WHERE id = ?").bind(id).first<{ name: string; url: string | null; grab: string; src_meta: string }>();
  if (r?.src_meta) return (({ from, ...x }: Partial<FileOrigin>) => (from ? ({ from, ...x } as FileOrigin) : undefined))(JSON.parse(r.src_meta) as Partial<FileOrigin>);
  if (!r || r.grab !== "done" || !isSphUrl(r.url) || !env.CATCHER_API_KEY) return undefined;
  const info = await catcherInfo(env, r.url!, grabFetch);
  const origin = await tradOrigin(info.origin);
  const auto = !!origin?.caption && r.name === `${oldTitle(info.title)}.mp4`;
  await db
    .prepare("UPDATE locker_items SET src_meta = ?2, body = CASE WHEN body = '' THEN ?3 ELSE body END, taken_at = COALESCE(?4, taken_at), name = COALESCE(?5, name) WHERE id = ?1 AND src_meta = '' AND url = ?6")
    .bind(id, JSON.stringify(origin ?? {}), origin ? searchText(origin) : "", origin?.publishedAt?.slice(0, 10) ?? null, auto ? `${sphTitle(origin!.caption!) || SPH_NAME}.mp4` : null, r.url)
    .run();
  await tagFromOrigin(db, id, origin?.tags).catch((e) => console.error("sph tags", id, e instanceof Error ? e.message : "error"));
  return origin ?? undefined;
}

/** 剛存進來（或換了網址）的視頻號連結：標記等著下載，並叫背景開始。不是視頻號、檔案總管、還沒設定金鑰＝不做事，回 false。 */
export async function startGrab(env: Env, db: D1Database, id: string | null, opts: { retry?: boolean } = {}): Promise<boolean> {
  if (!id || !env.CATCHER_API_KEY) return false;
  const it = await db.prepare("SELECT owner_sub, kind, url, grab FROM locker_items WHERE id = ?").bind(id).first<{ owner_sub: string; kind: string; url: string | null; grab: string }>();
  if (!it || it.kind !== "link" || it.owner_sub === FM_OWNER || !isSphUrl(it.url)) return false;
  // 按「重新下載」時正在做的不要重來（同時按兩次、還在排隊）。
  if (opts.retry && (it.grab === "wait" || it.grab === "work")) return true;
  // 下載期間不抓連結的預覽圖（視頻號的網頁沒有內容，抓到的是空白頁）；沒下載成才補抓。
  await db.prepare("UPDATE locker_items SET grab = 'wait', grab_note = '', grab_tries = 0, grab_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), preview_at = COALESCE(preview_at, datetime('now')), shot_try = 3 WHERE id = ?").bind(id).run();
  await sendGrab(env, id);
  return true;
}
const sendGrab = (env: Env, id: string, delaySeconds = 0): Promise<unknown> => Promise.resolve((env.PUSH_JOBS ?? env.JOBS)?.send({ type: "sph", itemId: id }, delaySeconds ? { delaySeconds } : undefined)).catch(() => undefined);

type Row = { id: string; owner_sub: string; name: string; url: string; thumb_key: string | null; created_by: string | null; grab_tries: number };

/** 背景：下載一支。回傳結果（測試與預覽版用）。 */
export async function runGrab(env: Env, db: D1Database, id: string): Promise<"done" | "fail" | "wait" | "skip"> {
  // 先搶下這一支（佇列與排程同時叫到時只有一個做）。
  const took = await db
    .prepare(`UPDATE locker_items SET grab = 'work', grab_tries = grab_tries + 1, grab_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND kind = 'link' AND (grab = 'wait' OR (grab = 'work' AND grab_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${STALE_MIN} minutes')))`)
    .bind(id)
    .run();
  if (!took.meta?.changes) return "skip";
  const it = await db.prepare("SELECT id, owner_sub, name, url, thumb_key, created_by, grab_tries FROM locker_items WHERE id = ?").bind(id).first<Row>();
  if (!it) return "skip";
  const giveUp = async (note: string): Promise<"fail"> => {
    // 維持連結：把預覽圖的補抓打開，至少有縮圖。url 也要一樣，才不會蓋掉剛換的新網址。
    await db.prepare("UPDATE locker_items SET grab = 'fail', grab_note = ?, preview_at = NULL, shot_try = 0 WHERE id = ? AND grab = 'work' AND url = ?").bind(note.slice(0, 200), id, it.url).run();
    return "fail";
  };
  const later = async (note: string, sec: number, free = false): Promise<"wait" | "fail"> => {
    if (!free && it.grab_tries >= MAX_TRIES) return giveUp(note);
    await db.prepare(`UPDATE locker_items SET grab = 'wait'${free ? ", grab_tries = grab_tries - 1" : ""} WHERE id = ? AND grab = 'work'`).bind(id).run();
    await sendGrab(env, id, sec);
    return "wait";
  };
  const bucket = env.MEDIA;
  if (!bucket) return giveUp("尚未設定檔案儲存空間");
  let temp = "";
  try {
    const info = await catcherInfo(env, it.url, grabFetch);
    const origin = await tradOrigin(info.origin);
    const job = await catcherJob(env, { url: it.url, kind: "video" }, { fetch: (...a) => grabFetch(...a), sleep: grabSleep });
    if (!job.ok) return job.kind === "full" ? later(job.message, 60, true) : job.kind === "service" || job.kind === "blocked" ? later(job.message, job.kind === "blocked" ? 600 : 60) : giveUp(job.message);
    const res = await grabFetch(job.link, { headers: catcherAuth(env), signal: AbortSignal.timeout(300_000) });
    const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => undefined);
      return later(`影片下載失敗（${res.status}）`, 60);
    }
    if (!mime.startsWith("video/")) {
      await res.body.cancel().catch(() => undefined);
      return giveUp("這個視頻號內容不是影片（可能是圖文）");
    }
    // 單檔上限、這位會員的剩餘空間：先用對方說的大小擋，沒說大小的邊存邊擋。會員中心這次沒有回答就不擋（影片已經下載好了，不要丟掉重來）。
    const room = await uploadRoom(env, db, it.owner_sub, Number(res.headers.get("content-length")) || 0, true);
    const max = Math.min(room.maxBytes, room.quota > 0 ? Math.max(0, room.quota - room.used) : room.maxBytes);
    temp = `${blobTempDir(it.owner_sub)}/${lockerId()}.mp4`;
    await streamToR2(bucket, temp, res.body as ReadableStream<Uint8Array>, mime, max);
    const got = await adoptBlob(bucket, db, temp, mime, it.created_by);
    if (!got) return later("影片沒有存好", 60);
    const title = it.name === SPH_NAME ? sphTitle(origin?.caption ?? info.title) || SPH_NAME : it.name;
    const name = `${title.replace(/\.mp4$/i, "").slice(0, 100)}.mp4`;
    const turn = () =>
      db
        .prepare(
          `UPDATE locker_items SET kind = 'video', name = ?3, r2_key = b.r2_key, thumb_key = b.thumb_key, mime = ?4, bytes = b.bytes, bytes_before = b.bytes, width = 0, height = 0, duration_sec = 0, compress = 'pending', content_hash = b.hash, blob_hash = b.hash,
             embed_url = NULL, ext_thumb = NULL, meta_chk = 0, grab = 'done', grab_note = '',
             src_meta = ?6, body = ?7, taken_at = ?8
           FROM file_blobs b WHERE b.hash = ?5 AND locker_items.id = ?1 AND locker_items.kind = 'link' AND locker_items.url = ?2`,
        )
        .bind(id, it.url, name, mime, got.row.hash, origin ? JSON.stringify(origin) : "", origin ? searchText(origin) : "", origin?.publishedAt?.slice(0, 10) ?? null)
        .run();
    let done = await turn();
    // 極少見：全站最後一份同樣的內容剛好在這一瞬間被刪掉，用剛下載的這份補回去。
    if (!done.meta?.changes && got.spare && !(await blobRow(db, got.row.hash)) && (await reviveBlob(db, { hash: got.row.hash, spare: got.spare, bytes: got.row.bytes, mime, by: it.created_by }))) done = await turn();
    if (got.spare) await dropSpare(bucket, db, got.spare);
    if (!done.meta?.changes) {
      // 下載期間這個連結被刪掉或換了網址：下載的影片不留。
      await releaseBlob(env, db, got.row.hash);
      return "skip";
    }
    temp = "";
    await db.batch(typeStmts(db, id, "video", { chk: "ok" })).catch(() => undefined);
    await tagFromOrigin(db, id, origin?.tags).catch((e) => console.error("sph tags", id, e instanceof Error ? e.message : "error"));
    if (it.thumb_key && !it.thumb_key.startsWith("blob/")) await bucket.delete(it.thumb_key).catch(() => undefined);
    if (!got.row.thumb_key) await saveThumb(env, db, got.row.hash, info.thumbnail).catch(() => undefined);
    await import("./mp4-duration.ts").then((m) => m.backfillLockerDurations(env, 3)).catch(() => undefined); // 長度、畫面大小；沒讀到的排程會補
    return "done";
  } catch (e) {
    if (temp) await dropSpare(bucket, db, temp).catch(() => undefined);
    if (e instanceof LockerError) return giveUp(e.message);
    if (e instanceof ImportError && e.code === "file_too_large") return giveUp("影片超過單檔上限，或雲頻道空間已滿");
    console.error("sph grab", id, e instanceof Error ? e.message : "error");
    return later("下載途中斷線", 60);
  }
}

/** 用視頻號的封面圖當縮圖。 */
async function saveThumb(env: Env, db: D1Database, hash: string, url: string): Promise<void> {
  const u = parseHttpsUrl(url);
  if (!u || !isPublicHost(u)) return;
  const res = await grabFetch(u.toString(), { headers: { accept: "image/*" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok || !/^image\//i.test(res.headers.get("content-type") ?? "") || Number(res.headers.get("content-length") ?? 0) > THUMB_MAX) return void (await res.body?.cancel().catch(() => undefined));
  const data = await res.arrayBuffer();
  const thumb = data.byteLength && data.byteLength <= THUMB_MAX ? await lockerThumbOf(env, data) : null;
  if (thumb) await setBlobThumb(env, db, hash, thumb);
}

/** 排程（每 10 分鐘）：叫了卻沒人做的、做到一半斷掉的，重新叫一次。 */
export async function tickGrab(env: Env): Promise<number> {
  if (!env.CATCHER_API_KEY) return 0;
  const { results } = await env.DB
    .prepare(`SELECT id FROM locker_items WHERE kind = 'link' AND ((grab = 'wait' AND grab_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 minutes')) OR (grab = 'work' AND grab_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${STALE_MIN} minutes'))) ORDER BY grab_at LIMIT 10`)
    .all<{ id: string }>();
  for (const r of results) await sendGrab(env, r.id);
  return results.length;
}

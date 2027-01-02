/**
 * 把東西存進某一位的雲端檔案：LINE、App、聊天、視頻號都走這裡（全站只有這裡會新增 locker_files）。
 * 誰看得到由呼叫的人用 quota.ts 的 levelFor 決定好；一樣的東西以前存過，就回原本那一個、不再存一次。
 */
import { DEPOT, FILE_NAME, type FileKind, type FileOrigin, type LevelChoice, type SqlValue, clip, extOfName, fileKind, isChatFolder, kindOfFile, kindOfUrl, twDay, videoLink } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, row, rows, st } from "../../kernel/db.ts";
import { fail, randomText, sha256 } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { readLater } from "../albums/texts.ts";
import { type Blob, putBlob, setThumb } from "../files/blobs.ts";
import { giveCode, newCodes } from "./codes.ts";
import { pressPhoto } from "./press.ts";
import { type Owner, mustFit } from "./quota.ts";

export type From = {
  owner: Owner;
  /** 誰放的（超級管理員可以替主人放）。 */
  by: string;
  source: "line" | "upload" | "chat";
  level: LevelChoice;
  folder?: string;
  /** LINE 訊息編號：同一則再送來一次，回上次存好的那一個。 */
  ref?: string;
  /** 大檔還沒存好就先給出去的分享編號：存好以後用同一個。 */
  held?: string | null;
};
/** had＝以前就存過一樣的，這次沒有再存。 */
export type Saved = { id: string; code: string; kind: FileKind; name: string; had?: true };
/**
 * 背景還要補的（fill.ts，每一種一個字）：c 照片壓小、i 讀影片聲音的長度大小日期、t 影片縮圖、p 連結的標題和預覽圖、d 照片上印的日期。
 */
export type Todo = "c" | "i" | "t" | "p" | "d";
/** 這種檔案存進來以後要補哪些。 */
export const todoFor = (kind: FileKind): string => (kind === "image" ? "cd" : kind === "video" ? "it" : kind === "audio" ? "i" : "");
type New = {
  kind: FileKind; name: string; mime?: string; blob?: Pick<Blob, "key" | "hash" | "bytes">; same?: string; url?: string; embed?: string | null; thumb?: string | null;
  bytesIn?: number; width?: number; height?: number; seconds?: number; takenOn?: string | null; todo?: string; grab?: string; body?: string; origin?: unknown;
};

const COLS = ["id", "owner_id", "folder_id", "kind", "name", "file_key", "hash", "thumb_key", "same", "url", "embed_url", "mime", "bytes", "bytes_in", "width", "height", "seconds", "level", "rule_json", "source", "src_ref", "code", "taken_on", "todo", "grab", "by_id", "created_at", "updated_at", "origin_json", "body"];
/** 檔名：去掉不能用在檔名的字，太長的留住副檔名。 */
export function cleanName(v: unknown, or = "檔案"): string {
  const s = String(v ?? "").replace(/[\u0000-\u001f\\/]+/g, " ").replace(/\s+/g, " ").trim();
  if (s.length <= FILE_NAME) return s || or;
  const ext = extOfName(s);
  return ext ? `${s.slice(0, FILE_NAME - ext.length - 1)}.${ext}` : s.slice(0, FILE_NAME);
}

async function add(b: Base, f: From, x: New, more: (Stmt | null)[] = []): Promise<Saved> {
  const id = randomText(10);
  for (let round = 0; ; round++) {
    const code = f.held ?? (await newCodes(b, f.owner.id, 1))[0]!;
    const values: SqlValue[] = [
      id, f.owner.id, f.folder ?? "", x.kind, cleanName(x.name), x.blob?.key ?? null, x.blob?.hash ?? null, x.thumb ?? null, x.same ?? "", x.url ?? null, x.embed ?? null, x.mime ?? "", x.blob?.bytes ?? 0, x.bytesIn ?? x.blob?.bytes ?? 0,
      x.width ?? 0, x.height ?? 0, Math.round(x.seconds ?? 0), f.level.level, f.level.rule ? JSON.stringify(f.level.rule) : null, f.source, f.ref ?? null, code, x.takenOn ?? null, x.todo ?? "", x.grab ?? "", f.by, b.now, b.now, x.origin ? JSON.stringify(x.origin) : null, x.body ?? "",
    ];
    try {
      const [made] = await b.db.batch([
        st(b.db, `INSERT OR IGNORE INTO locker_files (${COLS.join(", ")}) VALUES (${COLS.map(() => "?").join(", ")})`, ...values),
        f.held ? giveCode(b, f.owner.id, f.ref ?? "", id) : st(b.db, "INSERT INTO locker_codes (owner_id, code, file_id) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM locker_files WHERE id = ?3)", f.owner.id, code, id),
        ...more.filter((s): s is Stmt => !!s),
      ]);
      // 同一則 LINE 訊息剛好有兩個程式同時在存：後到的用先存好的那一個。
      if (!made!.meta.changes) return (await byRef(b, f.owner.id, f.ref ?? "")) ?? fail(500, "error", "檔案沒有存成功，請再試一次");
      if (x.todo) await enqueue(b, { kind: "locker.fill", key: `locker.fill:${f.owner.id}`, payload: { owner: f.owner.id } });
      if (x.grab) await grabLater(b, id);
      if (loud(f.owner.id, f.level.level) && !isChatFolder(f.folder ?? "")) await tellLater(b, f.owner.id);
      return { id, code, kind: x.kind, name: cleanName(x.name) };
    } catch (e) {
      // 兩個檔案同時抽到同一個編號：換一個再試。
      if (round >= 3 || f.held || !/UNIQUE/i.test(e instanceof Error ? e.message : "")) throw e;
    }
  }
}
/** 請背景把這個視頻號連結下載成影片（grab.ts）。 */
export const grabLater = (b: Base, id: string): Promise<void> => enqueue(b, { kind: "locker.grab", key: `locker.grab:${id}`, payload: { id } });
/** 還沒下載好以前的名字。 */
export const SPH_NAME = "視頻號影片";
/** 有新的檔案：十分鐘後才通知訂閱的人（這段時間主人還可能改成私密、收回）。課程檔案下載的通知訂閱標籤的人（depot/tell.ts）。 */
export const tellLater = (b: Base, owner: string): Promise<void> => enqueue(b, owner === DEPOT ? { kind: "depot.tell", key: "depot.tell", payload: {}, delay: 600 } : { kind: "locker.tell", key: `locker.tell:${owner}`, payload: { owner }, delay: 600 });
/** 這種權限的新檔案要通知訂閱的人；私密、有連結、自訂的不說（課程檔案下載除了私密都說，發的時候再挑看得到的人）。 */
export const loud = (owner: string, level: string): boolean => (owner === DEPOT ? level !== "private" : ["public", "team", "platinum"].includes(level));

/** 檔案留在別的主機（NAS）上的影片：只登記，不搬、不排背景工作、不通知。at＝原本發布的時間，清單照它排。 */
export async function saveFar(b: Base, x: { owner: string; ref: string; folder: string; level: LevelChoice; key: string; name: string; mime: string; bytes: number; seconds: number; width: number; height: number; at: string | null; origin: FileOrigin; tags: string[] }): Promise<Saved> {
  const r = await add(b, { owner: { id: x.owner } as Owner, by: "", source: "upload", level: x.level, folder: x.folder, ref: x.ref }, {
    kind: "video", name: x.name, mime: x.mime, width: x.width, height: x.height, seconds: x.seconds, takenOn: x.at && twDay(Date.parse(x.at)), origin: x.origin, body: [x.origin.caption, x.origin.author].filter(Boolean).join("\n").slice(0, 20_000),
  }, []);
  await b.db.batch([st(b.db, "UPDATE locker_files SET file_key = ?, bytes = ?, bytes_in = ?, tags_json = ?, told = 1, created_at = ? WHERE id = ?", x.key, x.bytes, x.bytes, x.tags.length ? JSON.stringify(x.tags) : null, x.at ?? b.now, r.id)]);
  return r;
}

const SAVED = "SELECT id, code, kind, name FROM locker_files WHERE owner_id = ?";
export const byRef = (b: Base, owner: string, ref: string): Promise<Saved | null> => row<Saved>(b.db, `${SAVED} AND src_ref = ?`, owner, ref);
/** 一則訊息存成的檔案（一則文字裡可以有好幾個連結：編號#0、編號#1…）。 */
export const savedBy = (b: Base, owner: string, message: string): Promise<Saved[]> => rows<Saved>(b.db, `${SAVED} AND src_ref >= ? AND src_ref < ? AND deleted_at IS NULL ORDER BY src_ref`, owner, message, `${message}$`);
async function hadSame(b: Base, owner: string, same: string): Promise<Saved | null> {
  const r = await row<Saved>(b.db, `${SAVED} AND same = ? AND deleted_at IS NULL ORDER BY created_at LIMIT 1`, owner, same);
  return r && { ...r, had: true };
}
/** 別的會員也存過一樣的（最多 5 位；設成私密、有連結、自訂的不說）。 */
export async function alsoBy(b: Base, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const got = await rows<{ who: string }>(
    b.db,
    "SELECT DISTINCT o.owner_id AS who FROM json_each(?) j CROSS JOIN locker_files f ON f.id = j.value CROSS JOIN locker_files o ON o.same = f.same AND o.same <> '' AND o.owner_id <> f.owner_id WHERE f.same <> '' AND o.level IN ('public', 'team', 'platinum') AND o.deleted_at IS NULL LIMIT 5",
    JSON.stringify(ids),
  );
  const cards = await b.roster.cards(got.map((r) => r.who)).catch(() => new Map());
  return got.flatMap((r) => cards.get(r.who)?.name ?? []);
}

/** 照片：在記憶體裡壓好再存。別人存過一模一樣的，直接用壓好的那一份。 */
export async function savePhoto(b: Base, f: From, data: ArrayBuffer, type: string, name: string): Promise<Saved> {
  const again = f.ref ? await byRef(b, f.owner.id, f.ref) : null;
  if (again) return again;
  const same = await sha256(data);
  const had = await hadSame(b, f.owner.id, same);
  if (had) return had;
  await mustFit(b, f.owner, data.byteLength);
  const done = await row<{ key: string; hash: string; bytes: number; mime: string; width: number; height: number; taken_on: string | null }>(
    b.db, "SELECT b.key, b.hash, b.bytes, f.mime, f.width, f.height, f.taken_on FROM locker_files f CROSS JOIN blobs b ON b.hash = f.hash WHERE f.same = ? AND f.same <> '' AND f.kind = 'image' AND f.todo NOT LIKE '%c%' LIMIT 1", same,
  );
  let [blob, meta] = [done as Pick<Blob, "key" | "hash" | "bytes"> | null, done && { mime: done.mime, width: done.width, height: done.height, takenOn: done.taken_on }];
  if (!blob || !(await b.env.MEDIA.head(blob.key))) {
    const p = await pressPhoto(b, data, type);
    blob = await putBlob(b, p.data, p.type, f.by, p.ext);
    if (p.thumb) await setThumb(b, blob.hash, p.thumb);
    meta = { mime: p.type, width: p.width, height: p.height, takenOn: p.takenOn };
  }
  // LINE 傳來的多半是海報、課表：排隊讀圖上的字。已經有拍攝日期的，不用再看照片上印的日期。
  return add(b, f, { kind: "image", name, blob, same, bytesIn: data.byteLength, ...meta, todo: meta?.takenOn ? "" : "d" }, [f.source === "line" ? readLater(b, blob.key, "poster") : null]);
}
/** 已經在檔案庫裡的（App 傳好的、從 LINE 抓下來的大檔）。照片先原樣放上去，馬上看得到，背景再壓小。 */
export async function saveBlob(b: Base, f: From, blob: Pick<Blob, "key" | "hash" | "bytes">, o: { name: string; type?: string; seconds?: number }): Promise<Saved> {
  const again = f.ref ? await byRef(b, f.owner.id, f.ref) : null;
  if (again) return again;
  const had = await hadSame(b, f.owner.id, blob.hash);
  if (had) return had;
  await mustFit(b, f.owner, blob.bytes);
  const { kind, mime } = kindOfFile(o.name, o.type);
  return add(b, f, { kind, name: o.name, mime, blob, same: blob.hash, seconds: o.seconds, todo: todoFor(kind) });
}
/** 一段文字：存成文字檔，檔名用第一行。開頭的記號讓 Windows 打開不會變亂碼。 */
export async function saveText(b: Base, f: From, text: string): Promise<Saved> {
  const again = f.ref ? await byRef(b, f.owner.id, f.ref) : null;
  if (again) return again;
  const body = text.trim();
  const data = new TextEncoder().encode(`\uFEFF${body}`).buffer as ArrayBuffer;
  const same = await sha256(data);
  const had = await hadSame(b, f.owner.id, same);
  if (had) return had;
  await mustFit(b, f.owner, data.byteLength);
  const title = clip((body.split(/\r?\n/)[0] ?? "").replace(/[\\/:*?"<>|]/g, " ").trim(), 30) || "文字";
  return add(b, f, { kind: "text", name: `${title}.txt`, mime: "text/plain; charset=utf-8", blob: await putBlob(b, data, "text/plain; charset=utf-8", f.by, "txt"), same, body: body.slice(0, 20_000) });
}

/** 貼上的網址：http、https 都收（不改寫，有些網站只有 http）；不是公開網址的回 null。 */
export function linkOf(input: unknown): URL | null {
  const s = String(input ?? "").trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}
/** 同一支影片、同一頁算一樣：YouTube 換成編號，追蹤用的參數拿掉。 */
export function sameUrl(u: URL): string {
  const v = videoLink(u.href);
  if (v) return `${v.type}:${v.ref}`;
  const x = new URL(u.href);
  for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|igsh|si$|mibextid)/i.test(k)) x.searchParams.delete(k);
  x.hash = "";
  return x.href.replace(/\/$/, "");
}
/** 連結：先用網站的名字存起來，馬上看得到；標題和預覽圖在背景抓好再換上。 */
export async function saveLink(b: Base, f: From, input: string, o: { name?: string } = {}): Promise<Saved> {
  const again = f.ref ? await byRef(b, f.owner.id, f.ref) : null;
  if (again) return again;
  const u = linkOf(input) ?? fail(400, "bad_url", "網址格式不正確，請複製完整的網址再試一次");
  const same = sameUrl(u);
  const had = await hadSame(b, f.owner.id, same);
  if (had) return had;
  if (f.owner.quota.gb === null) await mustFit(b, f.owner, 0);
  const kind = kindOfUrl(u);
  // 視頻號的網頁沒有內容：下載期間不抓標題和預覽圖，沒下載成才補抓。聊天裡貼的只留連結，不下載。
  const sph = isSph(u) && f.source !== "chat" && !!b.env.CATCHER_API_KEY;
  return add(b, f, { kind, name: o.name?.trim() || (sph ? SPH_NAME : linkTitle(kind, u)), url: u.href, same, ...(sph ? { grab: "doing" } : { todo: "p" }) });
}
/** 微信視頻號的分享網址：會在背景下載成影片（grab.ts）。 */
export const isSph = (u: URL): boolean => u.hostname === "weixin.qq.com" && /^\/sph\/[\w-]+/.test(u.pathname);
/** 還沒抓到標題以前的名字。 */
export const linkTitle = (kind: FileKind, u: URL): string => (kind === "web" ? u.hostname.replace(/^www\./, "") : fileKind(kind).title);

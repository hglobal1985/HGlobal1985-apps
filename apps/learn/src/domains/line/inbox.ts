/**
 * 收件匣：LINE 傳來的東西先記下來，再存進他的雲端檔案。
 * 存不成的每十分鐘自動再試（最多 6 次）；會員中心沒回答時先留著：不可以說他不能用，也不可以先存（創辦人的不能先變成公開）。
 */
import { RosterDown } from "../../../../../packages/member-kit/src/types.ts";
import { extOfName, fileKind, iso, kindOfFile } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, row, run, st } from "../../kernel/db.ts";
import { HttpError } from "../../kernel/http.ts";
import { type JobOut, enqueue } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { adopt, pour, setThumb, tempKey } from "../files/blobs.ts";
import { giveCode, heldCode } from "../locker/codes.ts";
import { levelFor, mustFit, ownerOf } from "../locker/quota.ts";
import { type From, type Saved, alsoBy, isSph, saveBlob, saveLink, savePhoto, saveText } from "../locker/save.ts";
import { contentOf, sizeIn, typeIn } from "./api.ts";
import { coded } from "./errors.ts";
import { BIG, HOLD_DAYS, MAX_TRIES, dropHeld, heldFile } from "./hold.ts";
import { knownAs } from "./poster.ts";
import { type Thing, urlsIn } from "./say.ts";

const DAY = 86_400_000;

export type Item = {
  message_id: string; line_id: string; kind: Thing["kind"]; name: string; bytes: number; seconds: number; text: string;
  state: "wait" | "hold" | "doing" | "done" | "same" | "skip" | "fail"; held: number; tries: number; note: string; files_json: string | null; sent_at: string; created_at: string;
};
export const filesIn = (x: Pick<Item, "files_json">): string[] => parse<string[]>(x.files_json, []);
/** 收進收件匣：綁好的等著存；還沒綁定的先保留（他已經有「請先綁定」的回覆，之後存好不用再回）。同一則再送來一次不會有第二列。 */
export const putIn = (b: Base, line: string, t: Thing): Stmt =>
  st(
    b.db,
    `INSERT OR IGNORE INTO line_inbox (message_id, line_id, kind, name, bytes, seconds, text, state, replied, sent_at, created_at, updated_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, CASE WHEN x.bound THEN 'wait' ELSE 'hold' END, 1 - x.bound, ?8, ?9, ?9 FROM (SELECT EXISTS (SELECT 1 FROM line_binds WHERE line_id = ?2) AS bound) x`,
    t.id, line, t.kind, t.name, t.bytes, t.seconds, t.text, t.sentAt, b.now,
  );
export async function mark(b: Base, id: string, state: Item["state"], note = "", o: { files?: string[]; bytes?: number; tries?: number } = {}): Promise<void> {
  await run(b.db, "UPDATE line_inbox SET state = ?1, note = ?2, files_json = COALESCE(?3, files_json), bytes = COALESCE(?4, bytes), tries = COALESCE(?5, tries), updated_at = ?6 WHERE message_id = ?7", state, note.slice(0, 300), o.files ? JSON.stringify(o.files) : null, o.bytes ?? null, o.tries ?? null, iso(), id);
}

/** 沒有檔名的照片、影片、語音：用他傳的時間取名。 */
const TITLE: Record<string, string> = { image: "LINE照片", video: "LINE影片", audio: "LINE語音", file: "LINE檔案" };
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac" };
export function nameFor(x: Pick<Item, "kind" | "name" | "sent_at">, type: string): string {
  if (x.name) return x.name;
  const at = new Date(Date.parse(x.sent_at) + 8 * 3600_000).toISOString();
  return `${TITLE[x.kind]}_${at.slice(0, 10).replaceAll("-", "")}_${at.slice(11, 19).replaceAll(":", "")}.${EXT[type] ?? { image: "jpg", video: "mp4", audio: "m4a" }[x.kind as "image"] ?? "bin"}`;
}

/** 太大了，等一下在背景存。 */
class Later extends Error {
  readonly bytes: number;
  constructor(bytes: number) {
    super("檔案比較大，在背景存");
    this.bytes = bytes;
  }
}
/** 再試也沒有用。 */
class Stop extends Error {
  readonly code: string;
  constructor(code: string, why: string) {
    super(why);
    this.code = code;
  }
}
/** 內容：以前先保留下來的，或直接向 LINE 拿。 */
async function open(b: Base, x: Item): Promise<Response> {
  if (x.held) return (await heldFile(b, x.message_id)) ?? stop("E02", `已超過 ${HOLD_DAYS} 天保留期限，請重新傳一次`);
  const res = await contentOf(b.env, x.message_id);
  if (res.status === 404 || res.status === 410) return stop("E02", "LINE 已經不保留這個檔案了，請重新傳一次");
  if (res.status !== 200 || !res.body) throw new Error(`LINE 的內容還沒準備好（${res.status}）`);
  return res;
}
const stop = (code: string, why: string): never => {
  throw new Stop(code, why);
};
/** 影片的預覽圖（LINE 給的）；拿不到就算了，之後背景會自己抓一格。 */
async function preview(b: Base, x: Item): Promise<ArrayBuffer | null> {
  try {
    const res = x.held ? await heldFile(b, x.message_id, true) : await contentOf(b.env, x.message_id, true);
    return res?.status === 200 ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** 存一則。quick＝剛收到、時間不多：大的先不存。 */
async function save(b: Base, x: Item, member: string, quick: boolean): Promise<Saved[]> {
  const owner = await ownerOf(b, member);
  if (!owner.can) return stop("E01", `「雲端檔案」目前開放給「${owner.minRank}」以上的會員使用。`);
  if (quick && x.bytes > BIG) throw new Later(x.bytes);
  const from: From = { owner, by: member, source: "line", level: levelFor(owner, "line"), ref: x.message_id, held: quick ? null : await heldCode(b, member, x.message_id) };
  if (x.kind === "text") {
    const urls = urlsIn(x.text);
    if (!urls.length) return [await saveText(b, from, x.text)];
    const list: Saved[] = [];
    for (const [i, u] of urls.entries()) list.push(await saveLink(b, { ...from, held: null, ref: `${x.message_id}#${i}` }, u));
    return list;
  }
  const res = await open(b, x);
  const type = typeIn(res);
  const size = sizeIn(res) || x.bytes;
  if (quick && size > BIG) {
    await res.body?.cancel().catch(() => undefined);
    throw new Later(size);
  }
  // 照片（在 LINE 裡用「檔案」傳的照片原圖也算）在記憶體裡壓；LINE 有時不寫是什麼格式。
  if (size <= BIG && (x.kind === "image" || (x.kind === "file" && kindOfFile(x.name, type).kind === "image"))) {
    return [await savePhoto(b, from, await res.arrayBuffer(), type.startsWith("image/") ? type : "image/jpeg", nameFor(x, type))];
  }
  await mustFit(b, owner, size);
  const mime = x.kind === "video" && !type.startsWith("video/") ? "video/mp4" : type;
  const name = nameFor(x, mime);
  const key = tempKey(extOfName(name) || EXT[mime] || "");
  await pour(b, key, res.body as ReadableStream<Uint8Array>, mime, (await b.settings("locker")).fileMaxMb * 1024 * 1024);
  const blob = (await adopt(b, key, mime, member)) ?? stop("E09", "存檔時發生錯誤");
  const pic = x.kind === "video" && !blob.thumb_key ? await preview(b, x) : null;
  if (pic?.byteLength) await setThumb(b, blob.hash, pic);
  return [await saveBlob(b, from, blob, { name, type: mime, seconds: x.seconds })];
}

/** 以前存過：若那一張被認成課表、海報，就說是哪個中心的，比檔名好認。 */
async function sameText(b: Base, x: Saved): Promise<string> {
  const what = x.kind === "image" ? "照片" : x.kind === "video" ? "影片" : fileKind(x.kind).label;
  return (await knownAs(b, x.id).catch(() => null)) ?? `這個${what}已經存過了（「${x.name}」），這次不重複存。`;
}
/** 存好以後要提醒的：別人也存過一樣的、有幾個連結以前存過。 */
async function noteFor(b: Base, x: Item, fresh: Saved[], had: Saved[]): Promise<string> {
  const what = x.kind === "image" ? "照片" : x.kind === "video" ? "影片" : x.kind === "text" ? (urlsIn(x.text).length ? "連結" : "文字") : "檔案";
  const names = await alsoBy(b, fresh.map((s) => s.id));
  const sph = !!b.env.CATCHER_API_KEY && x.kind === "text" && urlsIn(x.text).some((u) => isSph(new URL(u)));
  return [
    had.length ? `提醒：另外 ${had.length} 個連結以前存過，沒有重複存。` : "",
    names.length ? `提醒：${names.join("、")}也存過一樣的${what}。` : "",
    sph ? "提醒：視頻號影片正在下載成 MP4，幾分鐘後會在雲端檔案自動換成影片。" : "",
  ].filter(Boolean).join("\n");
}

/**
 * 存收件匣裡的這一則（先搶下來再做，同一則不會有兩個程式一起存）。
 * 回 "down"＝會員中心沒回答，同一位的其他幾則也先不用試。
 */
export async function store(b: Base, id: string, quick = false): Promise<"down" | void> {
  const x = await row<Item & { member: string; bound_at: string }>(
    b.db,
    `UPDATE line_inbox SET state = 'doing', tries = tries + 1, updated_at = ?1 WHERE message_id = ?2 AND state = 'wait' AND EXISTS (SELECT 1 FROM line_binds WHERE line_id = line_inbox.line_id)
     RETURNING *, (SELECT member_id FROM line_binds WHERE line_id = line_inbox.line_id) AS member, (SELECT created_at FROM line_binds WHERE line_id = line_inbox.line_id) AS bound_at`,
    iso(), id,
  );
  if (!x) return;
  try {
    const list = await save(b, x, x.member, quick);
    const [fresh, had] = [list.filter((s) => !s.had), list.filter((s) => s.had)];
    if (fresh.length) await mark(b, id, "done", await noteFor(b, x, fresh, had), { files: fresh.map((s) => s.id) });
    else {
      const links = x.kind === "text" && urlsIn(x.text).length > 0;
      await mark(b, id, "same", had.length > 1 ? `這 ${had.length} 個連結都已經存過了，這次不重複存。` : links ? "這個連結已經存過了，這次不重複存。" : await sameText(b, had[0]!), { files: had.map((s) => s.id) });
      // 還在存的時候先給過網址：那個網址改成打開以前存的那一個。
      if (!quick) await giveCode(b, x.member, id, had[0]!.id).run();
    }
    if (x.held) b.after(dropHeld(b, [id]), "清掉先保留的");
  } catch (e) {
    return failed(b, x, e);
  }
}
async function failed(b: Base, x: Item & { bound_at: string }, e: unknown): Promise<"down" | void> {
  const id = x.message_id;
  if (e instanceof Later) {
    await mark(b, id, "wait", "", { bytes: e.bytes, tries: 0 });
    return enqueue(b, { kind: "line.save", key: `line.save:${id}`, payload: { id } });
  }
  if (e instanceof RosterDown) {
    // 不是檔案的問題，不算一次失敗；從收到（或綁好）算起最多等一天。至少記 1 次：等著回覆的那一邊才知道已經試過了。
    if (Date.now() - Math.max(Date.parse(x.created_at), Date.parse(x.bound_at)) > DAY) return mark(b, id, "fail", coded("E09", "超過 1 天都沒有存成功，請重新傳一次"));
    await mark(b, id, "wait", coded("E07", "會員中心這次沒有回答，等一下再存"), { tries: Math.max(1, x.tries - 1) });
    return "down";
  }
  if (e instanceof Stop) return mark(b, id, e.code === "E01" ? "skip" : "fail", coded(e.code, e.message));
  if (e instanceof HttpError && e.status < 500) return mark(b, id, "fail", coded({ too_big: "E03", full: "E04", no_space: "E04", bad_url: "E08" }[e.code] ?? "E09", e.message));
  const last = x.tries >= MAX_TRIES;
  await mark(b, id, last ? "fail" : "wait", coded("E05", e instanceof Error ? e.message : "讀不到內容"));
  if (last) logError(b, "LINE 收檔", e, { message: id });
}
/** 綁好以後、十分鐘一次的補存：這個 LINE 還沒存的，一則試一次。 */
export async function catchUp(b: Base & { left: () => number }, line: string): Promise<JobOut> {
  const list = (await b.db.prepare(`SELECT message_id AS id FROM line_inbox WHERE line_id = ? AND state = 'wait' AND tries < ${MAX_TRIES} ORDER BY created_at, message_id LIMIT 200`).bind(line).all<{ id: string }>()).results;
  for (const [i, x] of list.entries()) {
    if (b.left() < 60_000) return { again: 1, note: `還有 ${list.length - i} 則` };
    if ((await store(b, x.id)) === "down") return { note: "會員中心沒回答，下一輪再存" };
  }
}

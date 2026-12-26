/**
 * 微信視頻號的連結自動變成影片：先存成連結（馬上看得到），背景下載好了就在同一個檔案上換成 MP4。
 * 編號、網址、留言、讚、資料夾、誰看得到都不變，也不再另外通知。下載不成就維持連結，檔案頁寫明原因、可以按「重新下載」。
 */
import { type FileOrigin, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, run, st, write } from "../../kernel/db.ts";
import { HttpError, fail, notFound } from "../../kernel/http.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { traditional } from "../../kernel/trad.ts";
import { adopt, pour, setThumb, tempKey } from "../files/blobs.ts";
import { dropFiles } from "../media/store.ts";
import { CatchError, auth, catchInfo, catchVideo } from "./catcher.ts";
import { picFrom } from "./fill.ts";
import { ownerOf, usedBytes } from "./quota.ts";
import { SPH_NAME, cleanName, grabLater, isSph, linkOf } from "./save.ts";
import { dropWhy } from "./see.ts";

const TRIES = 3;
export const TAGS = 20;

/**
 * 說明文字 → 檔名：自己獨立一行的《》優先（句子中間的可能只是提到書名、法規名），再來任何一個《》，都沒有就用第一句。
 */
export function sphTitle(text: string): string {
  const clean = (t: string): string => [...cleanName(t.replace(/\?/g, "？").replace(/:/g, "：").replace(/[\\/*"<>|]/g, " "), "")].slice(0, 60).join("").trim();
  const book = clean((/^[^\S\n]*《([^《》\n]+)》[^\S\n]*$/m.exec(text) ?? /《([^《》]+)》/.exec(text))?.[1] ?? "");
  if (book) return book;
  const line = text.replace(/[#＃][^\s#＃]+/g, " ").split(/\r?\n/).map((x) => x.trim()).find((x) => /[\p{L}\p{N}]/u.test(x)) ?? "";
  return clean((/^.*?[。！？!?]+/.exec(line)?.[0] ?? line).replace(/。+$/, ""));
}
/** 帶進來的文字一律換成繁體；網址不動。 */
async function inTraditional(o: FileOrigin): Promise<FileOrigin> {
  const t = await traditional();
  const pairs = (x: [string, string][]): [string, string][] => x.map(([k, v]) => [t(k), t(v)]);
  return {
    ...o,
    ...(o.caption ? { caption: o.caption.split("\n").map(t).join("\n") } : {}),
    ...(o.author ? { author: t(o.author) } : {}),
    ...(o.counts ? { counts: pairs(o.counts) } : {}),
    ...(o.extra ? { extra: pairs(o.extra) } : {}),
  };
}
/** 搜尋用的文字：說明和作者。 */
export const originText = (o: Pick<FileOrigin, "caption" | "author">): string => [o.caption, o.author].filter(Boolean).join("\n").slice(0, 20_000);

type Row = { id: string; owner_id: string; name: string; url: string; thumb_key: string | null; tags_json: string | null; by_id: string; tries: number };
const MINE = "id = ? AND url = ? AND grab = 'doing' AND deleted_at IS NULL";

/** 工作 locker.grab：下載一支。 */
export async function grab(j: Job, p: { id: string }): Promise<JobOut> {
  // 先記一次再做：做到一半整個斷掉的也算一次，不會一直重來。
  const r = await row<Row>(j.db, "UPDATE locker_files SET tries = tries + 1 WHERE id = ? AND file_key IS NULL AND grab = 'doing' AND deleted_at IS NULL RETURNING id, owner_id, name, url, thumb_key, tags_json, by_id, tries", p.id);
  if (!r) return;
  const giveUp = async (note: string): Promise<JobOut> => {
    // 維持連結，補抓標題和預覽圖，至少有一張圖。
    if (await run(j.db, `UPDATE locker_files SET grab = 'fail', grab_note = ?, tries = 0, todo = 'p' WHERE ${MINE}`, note.slice(0, 200), r.id, r.url)) await enqueue(j, { kind: "locker.fill", key: `locker.fill:${r.owner_id}`, payload: { owner: r.owner_id } });
    return { note };
  };
  const again = async (note: string, sec: number, free = false): Promise<JobOut> => {
    if (!free && r.tries >= TRIES) return giveUp(note);
    if (free) await run(j.db, `UPDATE locker_files SET tries = tries - 1 WHERE ${MINE}`, r.id, r.url);
    return { again: sec, note };
  };
  if (r.tries > TRIES) return giveUp("試了三次都沒有下載成功");
  if (!j.env.CATCHER_API_KEY) return giveUp("下載服務還沒有設定");
  try {
    const info = await catchInfo(j.env, r.url);
    const from = await catchVideo(j.env, r.url);
    const res = await net.fetch(from, { headers: auth(j.env), signal: AbortSignal.timeout(300_000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !res.body) return await res.body?.cancel().catch(() => undefined), again(`影片下載失敗（${res.status}）`, 60);
    if (!type.startsWith("video/")) return await res.body.cancel().catch(() => undefined), giveUp("這個視頻號內容不是影片（可能是圖文）");
    // 會員中心這次沒回答就不擋容量：影片都下載好了，不要丟掉重來。
    const owner = await ownerOf(j, r.owner_id).catch(() => null);
    const room = owner?.quota.gb ? owner.quota.gb * 1024 ** 3 - (await usedBytes(j, r.owner_id)) : Infinity;
    if (room <= 0) return await res.body.cancel().catch(() => undefined), giveUp("雲端檔案空間已滿，沒有存成影片");
    const key = tempKey("mp4");
    await pour(j, key, res.body as ReadableStream<Uint8Array>, type, Math.min((await j.settings("locker")).fileMaxMb * 1024 * 1024, room));
    const blob = await adopt(j, key, type, r.by_id);
    if (!blob) return again("影片沒有存好", 60);
    if (!blob.thumb_key) await picFrom(j, info.pic).then((pic) => pic && setThumb(j, blob.hash, pic)).catch(() => undefined);
    return (await turn(j, r, blob, type, info)) ? { note: "換成影片了" } : (await dropFiles(j, [blob.key], dropWhy(r.owner_id), r.by_id), { note: "下載的時候連結被刪掉或換掉了" });
  } catch (e) {
    if (e instanceof CatchError) return e.why === "full" ? again(e.message, 60, true) : e.why === "blocked" ? again(e.message, 600) : e.why === "down" ? again(e.message, 60) : giveUp(e.message);
    if (e instanceof HttpError && e.status < 500) return giveUp(e.code === "too_big" ? "影片超過單檔上限，或雲端檔案空間已滿" : e.message);
    console.error("視頻號下載：", r.id, e instanceof Error ? e.message : "error");
    return again("下載途中斷線", 60);
  }
}
/** 在同一個檔案上換成影片；下載期間被刪掉、換了網址就不換，回 false。 */
async function turn(j: Job, r: Row, blob: { key: string; hash: string; bytes: number }, type: string, info: Awaited<ReturnType<typeof catchInfo>>): Promise<boolean> {
  const t = await traditional();
  const origin = info.more && (await inTraditional(info.more.origin));
  const tags = [...new Set([...(JSON.parse(r.tags_json || "[]") as string[]), ...(info.more?.tags ?? []).map(t)])].slice(0, TAGS);
  // 主人自己取過名字的不改。
  const title = r.name === SPH_NAME ? sphTitle(origin?.caption ?? t(info.title)) || SPH_NAME : r.name;
  const done = await run(
    j.db,
    `UPDATE locker_files SET kind = 'video', name = ?, file_key = ?, hash = ?, thumb_key = NULL, embed_url = NULL, mime = ?, bytes = ?, bytes_in = ?, width = 0, height = 0, seconds = 0,
       taken_on = ?, origin_json = ?, tags_json = ?, body = ?, grab = '', grab_note = '', tries = 0, todo = 'it', updated_at = ? WHERE ${MINE}`,
    `${title.replace(/\.mp4$/i, "").slice(0, 100)}.mp4`, blob.key, blob.hash, type, blob.bytes, blob.bytes, origin?.at ? twDay(Date.parse(origin.at)) : null, origin ? JSON.stringify(origin) : null, tags.length ? JSON.stringify(tags) : null,
    origin ? originText(origin) : "", j.now, r.id, r.url,
  );
  if (!done) return false;
  await dropFiles(j, [r.thumb_key], dropWhy(r.owner_id), r.by_id);
  await enqueue(j, { kind: "locker.fill", key: `locker.fill:${r.owner_id}`, payload: { owner: r.owner_id } });
  return true;
}
/** 「重新下載」：正在做的不重來。 */
export async function regrab(b: Base, id: string): Promise<void> {
  const r = (await row<{ url: string | null; file_key: string | null; grab: string }>(b.db, "SELECT url, file_key, grab FROM locker_files WHERE id = ? AND deleted_at IS NULL", id)) ?? notFound("這個檔案");
  const u = linkOf(r.url);
  if (r.file_key || !u || !isSph(u)) return fail(400, "not_sph", "只有視頻號的連結可以下載成影片");
  if (!b.env.CATCHER_API_KEY) return fail(503, "not_ready", "下載服務還沒有設定");
  if (r.grab === "doing") return;
  await write(b.db, [st(b.db, "UPDATE locker_files SET grab = 'doing', grab_note = '', tries = 0, todo = '' WHERE id = ?", id)]);
  await grabLater(b, id);
}

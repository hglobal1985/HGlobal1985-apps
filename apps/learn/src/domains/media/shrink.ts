/**
 * 舊照片重新壓縮：以前存的、太大的圖照現在的「圖片畫質」壓小，直接換掉原本的檔案（網址不變）。
 * 有人按、打 ok 才開始；一輪 12 張，可以中途停。每張會用掉一張縮圖額度（和縮圖一起算每月上限）。
 */
import type { ShrinkBoard } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { type Routes, get, post } from "../../kernel/router.ts";
import { type PicKind, squeeze } from "./store.ts";
import { rulesOf, takeThumb } from "./thumbs.ts";

/** 這麼大以上才值得再壓。 */
export const FAT = 500 * 1024;
const BATCH = 12;
/** 只動封面、海報、中心、相簿；Logo（要透明背景）、人物照的原圖（之後還要重新框）不動。 */
const KIND: Record<string, PicKind> = { cover: "cover", series: "cover", edm: "edm", center: "center", album: "album" };
export const isFat = (key: string, bytes: number): boolean => bytes >= FAT && !!KIND[key.split("/")[0]!] && /\.(jpe?g|png|webp|avif)$/i.test(key);

/** 半夜數完：新的加進來，不見的、變小的拿掉；壓過的留著，不會再壓第二次。 */
export async function saveFat(b: Base, list: readonly { key: string; bytes: number }[]): Promise<void> {
  const now = JSON.stringify(list.slice(0, 3000).map((x) => [x.key, KIND[x.key.split("/")[0]!], x.bytes]));
  await write(b.db, [
    st(b.db, "DELETE FROM big_pics WHERE state IN ('new', 'wait') AND key NOT IN (SELECT value ->> 0 FROM json_each(?))", now),
    st(b.db, "INSERT OR IGNORE INTO big_pics (key, kind, bytes) SELECT value ->> 0, value ->> 1, value ->> 2 FROM json_each(?)", now),
  ]);
}
async function board(b: Base): Promise<ShrinkBoard> {
  const list = await rows<{ state: string; n: number; bytes: number; saved: number }>(b.db, "SELECT state, COUNT(*) n, SUM(bytes) bytes, SUM(saved) saved FROM big_pics GROUP BY state");
  const of = (s: string) => list.find((x) => x.state === s) ?? { n: 0, bytes: 0, saved: 0 };
  const [fresh, wait, done, fail] = [of("new"), of("wait"), of("done"), of("fail")];
  return { left: fresh.n + wait.n, bytes: fresh.bytes + wait.bytes, on: wait.n > 0, done: done.n, saved: done.saved, fail: fail.n };
}
async function start(c: Ctx): Promise<ShrinkBoard> {
  const on = (await c.body<{ on?: boolean }>()).on === true;
  await write(c.db, [
    st(c.db, on ? "UPDATE big_pics SET state = 'wait' WHERE state = 'new'" : "UPDATE big_pics SET state = 'new' WHERE state = 'wait'"),
    audit(c, "file.shrink", "file", "", on ? "舊照片重新壓縮：開始" : "舊照片重新壓縮：先停下來"),
  ]);
  if (on) await enqueue(c, { kind: "media.shrink", key: "shrink" });
  return board(c);
}
export async function shrinkSome(j: Job): Promise<JobOut> {
  const list = await rows<{ key: string; kind: PicKind }>(j.db, "SELECT key, kind FROM big_pics WHERE state = 'wait' LIMIT ?", BATCH);
  if (!list.length) return { note: "都壓好了" };
  const [rules, out]: [Awaited<ReturnType<typeof rulesOf>>, Stmt[]] = [await rulesOf(j), []];
  let full = false;
  for (const x of list) {
    if (j.left() < 30_000) break;
    await j.guard();
    const obj = await j.env.MEDIA.get(x.key);
    if (!obj) {
      out.push(st(j.db, "DELETE FROM big_pics WHERE key = ?", x.key));
      continue;
    }
    if (!(await takeThumb(j, x.key, rules))) {
      full = true;
      break;
    }
    const data = await obj.arrayBuffer();
    const got = await squeeze(j, data, x.kind);
    const saved = data.byteLength - got.data.byteLength;
    // 看的人拿到的格式照檔案上寫的類型，不看檔名，所以檔名不用改。
    if (saved > 0) await j.env.MEDIA.put(x.key, got.data, { httpMetadata: { contentType: `image/${got.ext === "jpg" ? "jpeg" : got.ext}` } });
    out.push(st(j.db, "UPDATE big_pics SET state = 'done', saved = ? WHERE key = ?", Math.max(0, saved), x.key));
  }
  await write(j.db, out);
  if (full) {
    await run(j.db, "UPDATE big_pics SET state = 'new' WHERE state = 'wait'");
    return { note: "這個月的縮圖張數用完了，先停下來" };
  }
  return { again: 5, note: `這一輪壓了 ${out.length} 張` };
}
export const shrinkRoutes: Routes = [get("/admin/shrink", "super", board), post("/admin/shrink", "super", start)];

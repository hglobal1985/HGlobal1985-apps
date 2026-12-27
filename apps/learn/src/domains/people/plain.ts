/**
 * Google 沒有放照片的帳號，會自動給一張「一個底色、中間寫名字」的圖。那不算大頭照（CLAUDE.md 第 14 條）：
 * 上過台的人先看過一次，是這種圖就當作沒有大頭照——全站改用名字的第一個字，寰宇明星排到最後面。
 */
import type { Job } from "../../kernel/jobs.ts";
import { rows, type Stmt, st, write } from "../../kernel/db.ts";
import { net } from "../../kernel/net.ts";
import { bump } from "../../kernel/versions.ts";
import { rosterId } from "./who.ts";

/** 一次最多看幾張。 */
const MOST = 40;
/** 只有一個底色和幾個字的 PNG 壓完非常小（實際量過：每一點 0.04～0.37 個位元組），真的照片、手繪頭像都在 2 以上。 */
const THIN = 0.6;
export function isPlain(b: Uint8Array): boolean {
  if (b.length < 24 || ![0x89, 0x50, 0x4e, 0x47].every((v, i) => b[i] === v)) return false;
  const v = new DataView(b.buffer, b.byteOffset);
  return b.length / Math.max(1, v.getUint32(16) * v.getUint32(20)) < THIN;
}
export async function checkAvatars(j: Job): Promise<{ note: string }> {
  const cards = await j.roster.cards([...(await j.catalog()).people.values()].map(rosterId));
  const known = new Set((await rows<{ url: string }>(j.db, "SELECT url FROM plain_avatars")).map((r) => r.url));
  // 自己上傳的不看：他選什麼就是什麼。
  const todo = [...new Set([...cards.values()].flatMap((c) => (c.avatar && !c.own && /\/avatar\/[\w-]+\?v=/.test(c.avatar) && !known.has(c.avatar) ? [c.avatar] : [])))].slice(0, MOST);
  let plain = 0;
  const done: Stmt[] = [];
  for (const url of todo) {
    // 走公開的網址：會員中心的內部連線只回名冊資料，不給圖片。
    const res = await net.fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res?.ok) continue; // 這次拿不到：不知道不算，下一輪再看
    const is = isPlain(new Uint8Array(await res.arrayBuffer()));
    if (is) plain++;
    done.push(st(j.db, "INSERT OR REPLACE INTO plain_avatars (url, plain, at) VALUES (?, ?, ?)", url, is ? 1 : 0, new Date(j.ms).toISOString()));
  }
  if (done.length) await write(j.db, plain ? [...done, bump(j.db, "catalog")] : done);
  return { note: todo.length ? `看了 ${done.length} 張，${plain} 張是自動產生的${done.length < todo.length ? `；${todo.length - done.length} 張這次拿不到` : ""}` : "沒有新的" };
}

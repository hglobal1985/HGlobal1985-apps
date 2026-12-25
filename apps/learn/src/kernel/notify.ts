/**
 * 發通知：全站唯一的入口。種類登記在 packages/shared/src/notice-types/（預設不寄 Email）。
 * 同一件事只通知一次：給同一個 group，還沒讀的那一則會更新，不會多一則；once＝這輩子只發一次。
 */
import type { NoticeType } from "../shared.ts";
import { clip, noticeDef } from "../shared.ts";
import type { Base } from "./base.ts";
import { type Stmt, inChunks, rows, marks, st, write } from "./db.ts";
import { newId } from "./http.ts";
import { enqueue } from "./jobs.ts";

export type Notice = {
  type: NoticeType;
  to: string | readonly string[];
  title: string;
  body?: string;
  /** 點下去要去的網址。 */
  link?: string;
  /** 同一件事的代號。 */
  group?: string;
  /** 發過就不再發（就算已經讀了）。 */
  once?: boolean;
};
export async function notify(b: Base, n: Notice): Promise<number> {
  const def = noticeDef(n.type);
  if (!def) throw new Error(`通知種類「${n.type}」沒有登記`);
  let to = [...new Set(typeof n.to === "string" ? [n.to] : n.to)].filter(Boolean);
  if (n.group && n.once && to.length) {
    const had = new Set((await inChunks(to, 90, (part) => rows<{ member_id: string }>(b.db, `SELECT DISTINCT member_id FROM notices WHERE group_key = ? AND member_id IN (${marks(part.length)})`, n.group!, ...part))).map((r) => r.member_id));
    to = to.filter((x) => !had.has(x));
  }
  if (!to.length) return 0;
  const group = n.group ?? "";
  const list: Stmt[] = [];
  for (const m of to) {
    if (group) list.push(st(b.db, "DELETE FROM notices WHERE member_id = ? AND group_key = ? AND read_at IS NULL AND ? <> ''", m, group, group));
    list.push(st(b.db, "INSERT INTO notices (id, member_id, type, group_key, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", newId("n"), m, n.type, group, clip(n.title, 200), clip(n.body ?? "", 1000), n.link ?? "", b.now));
  }
  await write(b.db, list);
  if (def.push !== "none" || def.email) await enqueue(b, { kind: "notices.push", key: "notices.push", lane: "fast" });
  return to.length;
}

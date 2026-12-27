/** 示範資料專用（正式站沒有）：三筆等人審核的報名，審核的按鈕才按得到真的那一支網址。 */
import { iso } from "../src/shared.ts";
import { rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";

export async function seedOrders(env: Env): Promise<void> {
  const list = await rows<{ id: string; title: string }>(env.DB, "SELECT id, title FROM courses WHERE status = 'published' ORDER BY id LIMIT 2");
  const wait = [["partner", list[0]], ["newbie", list[0]], ["newbie", list[1]]] as const;
  await write(env.DB, wait.flatMap(([who, x], i) => (x ? [st(env.DB, "INSERT OR IGNORE INTO orders (id, member_id, course_id, title, state, via, need, ours, at) VALUES (?, ?, ?, ?, 'pending', 'ask', 1, 1, ?)", `ORD-20260101-DEMO0${i + 1}`, who, x.id, x.title, iso(Date.now() - (i + 1) * 3_600_000))] : [])));
}

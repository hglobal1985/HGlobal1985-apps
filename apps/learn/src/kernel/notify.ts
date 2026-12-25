/**
 * 發通知：全站唯一的入口。種類登記在 packages/shared/src/notice-types/（預設不寄 Email）。
 * 「同一件事只通知一次」：給同一個 group，24 小時內已經有一則的，就更新那一則（變回未讀、排到最上面、次數加一），
 * 手機不會再響一次。每個人各自一份，不會有「給某個職務的人看」的通知：要給誰，由發的人先問名冊。
 */
import type { NoticeType } from "../shared.ts";
import { clip, iso, noticeDef } from "../shared.ts";
import type { Base } from "./base.ts";
import { type Stmt, st, write } from "./db.ts";
import { newId } from "./http.ts";
import { enqueue } from "./jobs.ts";

export type Notice = {
  type: NoticeType;
  /** 會員編號；重複的、空的、不是人的（"@secretary"）會自動拿掉。 */
  to: string | readonly string[];
  title: string;
  body?: string;
  /** 點下去要去的網址。 */
  link?: string;
  /** 同一件事的代號。 */
  group?: string;
  /** 幾小時內算同一件事（預設 24）。 */
  hours?: number;
  /** 併進去時把內容接在後面（「小明、小華」）；不寫＝換成新的內容。 */
  add?: boolean;
  /** 併進去時手機也再響一次、信也再寄一次（只有「還沒做，再提醒一次」這種才用）。 */
  again?: boolean;
  /** 發過就不再發，就算已經讀了（以那一則還在不在算，通知保存 90 天）。 */
  once?: boolean;
};

/** 很多人一起通知時，一句最多放幾位。 */
const PER = 4000;
const WHO = "SELECT json_extract(value, '$[1]') FROM json_each(?1)";
const SAME = "group_key = ?2 AND group_key <> ''";

/** 要和別的寫入一起成功時用：list 放進同一個 batch，成功後再叫 wake()。 */
export function notified(b: Base, n: Notice): { list: Stmt[]; wake: () => Promise<void> } {
  const def = noticeDef(n.type);
  if (!def) throw new Error(`通知種類「${n.type}」沒有登記`);
  const to = [...new Set(typeof n.to === "string" ? [n.to] : n.to)].filter((x) => x && !x.startsWith("@"));
  const title = clip(n.title.trim(), 200);
  const body = clip((n.body ?? "").trim(), 1000);
  const link = n.link ?? "";
  const group = n.group ?? "";
  const cut = n.once ? "" : iso(b.ms - (n.hours ?? 24) * 3600_000);
  const state = def.push === "none" ? "done" : "wait";
  const list: Stmt[] = [];
  for (let i = 0; i < to.length; i += PER) {
    const who = JSON.stringify(to.slice(i, i + PER).map((m) => [newId("n"), m]));
    if (group && !n.once)
      list.push(
        st(
          b.db,
          `UPDATE notices SET n = n + 1, title = ?4, body = ${n.add ? "CASE WHEN ?5 = '' OR instr('、' || body || '、', '、' || ?5 || '、') > 0 THEN body WHEN body = '' THEN ?5 ELSE substr(body || '、' || ?5, 1, 1000) END" : "?5"}, link = ?6, read_at = NULL, created_at = ?7${n.again ? ", push_state = ?8, push_at = ?7, push_tries = 0, mailed_at = NULL" : ""}
            WHERE id IN (SELECT id FROM (SELECT id, MAX(created_at) FROM notices WHERE ${SAME} AND created_at > ?3 AND member_id IN (${WHO}) GROUP BY member_id))`,
          who, group, cut, title, body, link, b.now, ...(n.again ? [state] : []),
        ),
      );
    list.push(
      st(
        b.db,
        `INSERT INTO notices (id, member_id, type, group_key, title, body, link, created_at, push_at, push_state)
         SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), ?4, ?2, ?5, ?6, ?7, ?8, ?8, ?9 FROM json_each(?1)
          WHERE ?2 = '' OR NOT EXISTS (SELECT 1 FROM notices x WHERE x.${SAME} AND x.member_id = json_extract(json_each.value, '$[1]') AND x.created_at > ?3)`,
        who, group, cut, n.type, title, body, link, b.now, state,
      ),
    );
  }
  return { list, wake: async () => (to.length && state === "wait" ? enqueue(b, { kind: "notices.push", key: "notices.push", lane: "fast" }) : undefined) };
}
/** 發出去；回實際通知了幾位（once 的已經發過就是 0）。 */
export async function notify(b: Base, n: Notice): Promise<number> {
  const { list, wake } = notified(b, n);
  const did = (await write(b.db, list)).reduce((x, y) => x + y, 0);
  if (did) await wake();
  return did;
}
/** 這件事不算數了（取消報名、收回課表）：把同一件事的通知整則拿掉。放進同一個 batch。 */
export const unnotify = (b: Base, ...groups: [string, ...string[]]): Stmt => st(b.db, `DELETE FROM notices WHERE group_key IN (${groups.map(() => "?").join(", ")})`, ...groups);

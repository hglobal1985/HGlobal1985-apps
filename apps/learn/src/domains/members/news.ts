/** 會員中心發的通知（審核結果、夫妻、資料被更改…）放進行動大學的通知：清單、手機、信都只有這一份。 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st, write } from "../../kernel/db.ts";
import { notified, unnotify } from "../../kernel/notify.ts";
import { type NoticeType, iso, noticeDef } from "../../shared.ts";

/** 會員中心 notices/list 的一則（合約在 apps/id/README.md）。 */
export type News = { seq: number; member: string | null; type: string; title: string; body?: string; link?: string; group?: string; at: string };

/** 會員中心的種類 → 這裡的種類。add＝同一件事裡再來一則時，內容接在後面（中心、獎銜一起送審）。 */
const TYPES: Record<string, { type: NoticeType; add?: boolean }> = {
  "review.ask": { type: "task", add: true },
  "review.done": { type: "apply", add: true },
  "claim.new": { type: "task" },
  "invite.joined": { type: "invite" },
  "couple.bound": { type: "couple" },
  "couple.unbound": { type: "couple" },
  "couple.rank": { type: "couple" },
  "me.changed": { type: "changed" },
  "login.linked": { type: "login" },
  merged: { type: "merged" },
};
/** 一則最多寫兩句，加上「拿到第幾號」，要放得進同一批（一批一百句）。 */
const PAGE = 45;

function place(b: Base, x: News): { list: Stmt[]; wake: (() => Promise<void>) | null } {
  // 有人處理好了：還沒看的那一則從每個人手上拿掉
  if (x.type === "done") return { list: x.group ? [unnotify(b, x.group)] : [], wake: null };
  if (!x.member || !x.title) return { list: [], wake: null };
  // 沒有對到的種類照樣給他看：會員中心新加了一種，這裡還沒改，通知也不會不見
  const { type, add } = TYPES[x.type] ?? { type: "system" as const };
  const { list, wake } = notified(b, { type, to: x.member, title: x.title, body: x.body, link: x.link, group: x.group, add });
  return { list, wake: noticeDef(type)!.push === "none" ? null : wake };
}

/** 從第幾號以後拿起，一直拿到沒有新的為止；回放了幾則。 */
export async function followNews(b: Base, from: number): Promise<number> {
  let n = 0;
  for (let after = from; ; ) {
    const { list, next } = await b.id.call<{ list: News[]; next: number }>("notices/list", { after, limit: PAGE });
    if (!list.length) return n;
    const made = list.map((x) => place(b, x));
    // 通知和「拿到第幾號」一起存：中途壞掉不會漏，也不會發兩次
    await write(b.db, [...made.flatMap((m) => m.list), st(b.db, "UPDATE follow SET notices = ?, at = ? WHERE id = 1", next, iso(Date.now()))]);
    await made.find((m) => m.wake)?.wake?.();
    n += list.length;
    after = next;
  }
}

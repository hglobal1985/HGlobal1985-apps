/** 留言被檢舉：會員按「檢舉」，主辦中心的管理者或總部在「待辦」裡處理（刪掉、沒有問題）。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { hqMembers, rolesList } from "../../kernel/org.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import type { Todo } from "../../shared.ts";
import type { Catalog, Course } from "../catalog/types.ts";
import { type Raw, guestName, isGuest, lessonOf, short, talkLink } from "./talk.ts";
import { dropComment } from "./write.ts";

/** POST /comments/:id/report { why? } */
export async function reportComment(c: Ctx): Promise<{ ok: true }> {
  const r = (await row<{ m: string }>(c.db, "SELECT member_id AS m FROM comments WHERE id = ? AND status = 'ok'", c.params["id"]!)) ?? notFound("這則留言");
  if (r.m === c.me.id) return fail(400, "bad", "不能檢舉自己的留言");
  const why = String((await c.body<{ why?: string }>()).why ?? "").trim().slice(0, 200);
  await run(c.db, "INSERT INTO comment_reports (comment_id, member_id, why, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(comment_id, member_id) DO UPDATE SET why = ?3", c.params["id"]!, c.me.id, why, c.now);
  return { ok: true };
}

type Open = Raw & { why: string; n: number; since: string };
const OPEN = `SELECT x.*, 0 AS likes, 0 AS liked, r.n, r.since, r.why FROM (SELECT comment_id, COUNT(*) AS n, MIN(at) AS since, json_group_array(why) AS why FROM comment_reports WHERE done_at IS NULL GROUP BY comment_id ORDER BY since LIMIT 200) r
  JOIN comments x ON x.id = r.comment_id WHERE x.status = 'ok'`;
const courseOf = (cat: Catalog, r: Raw): Course | null => lessonOf(cat, r)?.course ?? cat.courses.get(r.course_id ?? "") ?? null;
/** 輪得到我處理的：總部全部；中心的管理者只有自己主辦的課。 */
async function mineOf(c: Ctx): Promise<Open[]> {
  const reach = await c.reach();
  if (!reach.any) return [];
  const [cat, list] = await Promise.all([c.catalog(), rows<Open>(c.db, OPEN)]);
  return list.filter((r) => {
    const x = courseOf(cat, r);
    return reach.all || (!!x && reach.course(x).edit);
  });
}
/** POST /comments/:id/settle { ok }：ok＝沒有問題；不然就把留言刪掉。 */
export async function settle(c: Ctx): Promise<unknown> {
  const id = c.params["id"]!;
  if (!(await mineOf(c)).some((r) => r.id === id)) return fail(409, "done", "這則已經處理過了");
  const done = st(c.db, "UPDATE comment_reports SET done_at = ? WHERE comment_id = ? AND done_at IS NULL", c.now, id);
  if ((await c.body<{ ok?: boolean }>()).ok) return write(c.db, [done]).then(() => ({ ok: true }));
  const r = await dropComment(c);
  await write(c.db, [done]);
  return r;
}

export const reportTodos: TodoSource = {
  kind: "talk", label: "留言被檢舉", unit: "則", icon: "ph-flag-fill", tint: "orange",
  mine: async (c) => {
    const list = await mineOf(c);
    if (!list.length) return { n: 0, items: [] };
    const [cat, cards] = await Promise.all([c.catalog(), c.roster.cards(list.map((r) => r.member_id).filter((m) => !isGuest(m))).catch(() => null)]);
    return {
      n: list.length,
      items: list.slice(0, 50).map((r): Todo => {
        const name = isGuest(r.member_id) ? guestName(r.guest_name) : (cards?.get(r.member_id)?.name ?? "寰宇會員");
        const why = [...new Set(parse<string[]>(r.why, []).filter(Boolean))].join("、");
        return {
          id: `talk:${r.id}`, kind: "talk", title: `${name} 的留言被檢舉`, at: r.since, link: talkLink({ course: courseOf(cat, r), kind: r.kind, id: r.target_id }, r.id),
          lines: [short(r.body), [`${r.n} 個人檢舉`, why].filter(Boolean).join("・")],
          buttons: [
            { label: "沒有問題", path: `/comments/${r.id}/settle`, body: { ok: true }, tone: "main" },
            { label: "刪除留言", path: `/comments/${r.id}/settle`, body: { ok: false }, tone: "no" },
          ],
        };
      }),
    };
  },
  waiting: async (b: Base) => {
    const [cat, list, hq, roles] = await Promise.all([b.catalog(), rows<Open>(b.db, OPEN), hqMembers(b), rolesList(b)]);
    return list.map((r) => {
      const units = new Set(courseOf(cat, r)?.hosts.map((h) => h.unit));
      const heads = roles.filter((x) => (x.role === "president" || x.role === "sound") && x.unit && units.has(x.unit)).map((x) => x.member);
      return { id: r.id, at: r.since, to: heads.length ? heads : hq };
    });
  },
};
/** 刪掉超過一天的留言真的清掉（「復原」只有十分鐘，多留一天是怕按錯來問）；處理完的檢舉留九十天。 */
export async function sweep(b: Base, day: string, old: string): Promise<number> {
  const [a] = await many<[{ id: string }]>(b.db, st(b.db, "SELECT id FROM comments WHERE gone_at IS NOT NULL AND gone_at < ? LIMIT 500", day));
  const ids = JSON.stringify(a.map((r) => r.id));
  await write(b.db, [
    a.length > 0 && st(b.db, "DELETE FROM likes WHERE kind = 'comment' AND target_id IN (SELECT value FROM json_each(?))", ids),
    a.length > 0 && st(b.db, "DELETE FROM counts WHERE kind = 'comment' AND target_id IN (SELECT value FROM json_each(?))", ids),
    a.length > 0 && st(b.db, "DELETE FROM comments WHERE id IN (SELECT value FROM json_each(?))", ids),
    st(b.db, "DELETE FROM comment_reports WHERE done_at IS NOT NULL AND done_at < ?", old),
  ]);
  return a.length;
}

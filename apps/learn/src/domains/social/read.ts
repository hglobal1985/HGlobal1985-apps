/** 看留言、可以 @ 的名字、誰說讚。 */
import type { CommentPage, CommentRow, Likers, MarkHint } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, row, rows, st } from "../../kernel/db.ts";
import { faceOf, facesOf } from "../../kernel/faces.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { whosOf } from "../catalog/index.ts";
import type { Lesson } from "../catalog/types.ts";
import { COLS, type Mark, type Raw, type Spot, isGuest, readable, rowsOf, spotOf, talkerOf } from "./talk.ts";

const PAGE = 20;
/** 這幾個地方的留言：主留言一頁幾則（置頂的在最前面），連同它們的回覆；封鎖的人不出現。 */
const LIST = (top: boolean, only = "") => `
WITH spots AS (SELECT json_extract(value, '$[0]') AS kind, json_extract(value, '$[1]') AS id FROM json_each(?1)),
main AS (
  SELECT x.*, COALESCE(n.likes + n.guest_likes, 0) AS likes
  FROM spots s CROSS JOIN comments x ON x.kind = s.kind AND x.target_id = s.id LEFT JOIN counts n ON n.kind = 'comment' AND n.target_id = x.id
  WHERE x.parent_id IS NULL AND x.status = 'ok' ${only} AND NOT EXISTS (SELECT 1 FROM comment_blocks b WHERE b.member_id = ?2 AND b.blocked_id = x.member_id)
  ORDER BY x.pinned_at IS NULL, ${top ? "likes DESC, " : ""}x.created_at DESC LIMIT ?3 OFFSET ?4
)
SELECT ${COLS}, x.likes, EXISTS (SELECT 1 FROM likes k WHERE k.kind = 'comment' AND k.target_id = x.id AND k.member_id = ?2) AS liked FROM main x
UNION ALL
SELECT ${COLS}, COALESCE(n.likes + n.guest_likes, 0) AS likes, EXISTS (SELECT 1 FROM likes k WHERE k.kind = 'comment' AND k.target_id = x.id AND k.member_id = ?2) AS liked
FROM main m CROSS JOIN comments x ON x.parent_id = m.id LEFT JOIN counts n ON n.kind = 'comment' AND n.target_id = x.id
WHERE x.status = 'ok' AND NOT EXISTS (SELECT 1 FROM comment_blocks b WHERE b.member_id = ?2 AND b.blocked_id = x.member_id)`;

/**
 * GET /comments?course=編號（整門課：每一筆教材的，加上整門課的）
 * GET /comments?kind=play|clip|course|file&id=編號&lesson=教材編號（只看這一個地方的）
 * 另外可以帶 sort=top（最多讚）、size=幾則、after=下一頁、focus=一定要出現的那一則（通知點進來的）。
 */
export async function listComments(c: Ctx): Promise<CommentPage> {
  const spots = await spotsOf(c);
  if (!spots.length) return { items: [], next: null, n: 0 };
  const where = JSON.stringify(spots);
  const [size, from, top, me] = [c.qn("size", PAGE, 1, 50), c.qn("after", 0, 0, 100_000), c.q("sort") === "top", talkerOf(c)];
  const [list, [sum]] = await many<[Raw, { n: number }]>(
    c.db,
    st(c.db, LIST(top), where, me, size + 1, from),
    st(c.db, "SELECT COUNT(*) AS n FROM json_each(?) s CROSS JOIN comments x ON x.kind = json_extract(s.value, '$[0]') AND x.target_id = json_extract(s.value, '$[1]') WHERE x.status = 'ok'", where),
  );
  const all = await rowsOf(c, list);
  const items = all.slice(0, size);
  const focus = from ? null : c.q("focus");
  if (focus && !items.some((r) => has(r, focus))) items.unshift(...(await one(c, where, focus)));
  return { items, next: all.length > size ? String(from + size) : null, n: sum?.n ?? 0 };
}
const has = (r: CommentRow, id: string): boolean => r.id === id || r.replies.some((x) => x.id === id);
/** 通知點進來的那一則不在第一頁：把那一串單獨拿來放最上面（要是這一頁本來就看得到的地方）。 */
const one = async (c: Ctx, where: string, id: string): Promise<CommentRow[]> =>
  rowsOf(c, await rows<Raw>(c.db, LIST(false, "AND x.id = (SELECT COALESCE(f.parent_id, f.id) FROM comments f WHERE f.id = ?5)"), where, talkerOf(c), 1, 0, id));

/** 看不到的地方（鎖住的課、教材）不給留言。 */
async function spotsOf(c: Ctx): Promise<[string, string][]> {
  const id = c.q("course");
  if (!id) {
    const at = await spotOf(c, c.q("kind"), c.q("id"), c.q("lesson"));
    return at.open ? [[at.kind, at.id]] : [];
  }
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const x = cat.courses.get(id) ?? notFound("這門課");
  const plays = new Set([...x.items, ...x.full].filter((l) => readable(g, l)).map((l) => l.play));
  return [...(g.course(x, true).open ? [["course", x.id] as [string, string]] : []), ...[...plays].map((p): [string, string] => ["play", p])];
}

export type Known = MarkHint & Mark;
/** 這裡可以 @ 的人：分享者排前面，再來是在這裡留過言的會員。 */
export async function knownAt(c: Ctx, at: Spot): Promise<Known[]> {
  const lessons: Lesson[] = at.lesson ? [at.lesson] : at.course ? [...at.course.items, ...at.course.full] : [];
  const speakers = [...new Map(lessons.flatMap((l) => l.people).map((p) => [p.person.id, p])).values()];
  const [g, ids] = await Promise.all([
    c.gate(),
    rows<{ m: string }>(c.db, "SELECT member_id AS m, MAX(created_at) AS at FROM comments WHERE kind = ? AND target_id = ? AND status = 'ok' GROUP BY member_id ORDER BY at DESC LIMIT 100", at.kind, at.id),
  ]);
  if (at.owner && !ids.some((r) => r.m === at.owner)) ids.unshift({ m: at.owner }); // 雲端檔案的主人
  const members = [...new Set([...speakers.map((p) => p.person.member ?? ""), ...ids.map((r) => r.m)])].filter((m) => m && !isGuest(m));
  const [who, faces, cards] = await Promise.all([whosOf(c, g, speakers), facesOf(c), members.length ? c.roster.cards(members).catch(() => null) : null]);
  const out = new Map<string, Known>();
  speakers.forEach((p, i) => {
    const m = p.person.member;
    out.set(p.person.name, { name: p.person.name, note: ["分享者", who[i]!.rank].filter(Boolean).join("・"), avatar: faceOf(faces, m ? cards?.get(m) : null, p.person.id), ...(m ? { m } : {}), p: p.person.id });
  });
  for (const { m } of ids) {
    const x = cards?.get(m);
    if (x && x.state !== "gone" && !out.has(x.name)) out.set(x.name, { name: x.name, note: [x.center?.name, x.rankName].filter(Boolean).join("・"), avatar: x.avatar, m });
  }
  return [...out.values()];
}
/** GET /comments/names?kind=&id=&lesson= */
export async function names(c: Ctx): Promise<{ items: MarkHint[] }> {
  const at = await spotOf(c, c.q("kind"), c.q("id"), c.q("lesson"));
  if (!at.open) return { items: [] };
  const me = c.viewer?.id;
  return { items: (await knownAt(c, at)).filter((x) => x.m !== me).map(({ name, note, avatar }) => ({ name, note, avatar })) };
}

/** GET /likers?kind=play|clip|file|comment&id=：誰說讚（自己排第一，其他新的在前面）；訪客只有人數。 */
export async function likers(c: Ctx): Promise<Likers> {
  const [kind, id] = [c.q("kind"), c.q("id")];
  if (!kind || !id || !["play", "clip", "file", "comment"].includes(kind)) return fail(400, "bad", "少了編號");
  // 留言的讚：照那則留言留在哪裡決定。
  const at = kind === "comment" ? await row<{ kind: string; id: string }>(c.db, "SELECT kind, target_id AS id FROM comments WHERE id = ? AND status = 'ok'", id) : { kind, id };
  if (!at || !(await spotOf(c, at.kind, at.id)).open) return { items: [], n: 0, guests: 0 };
  const [list, [sum]] = await many<[{ m: string }, { likes: number; guests: number }]>(
    c.db,
    st(c.db, "SELECT member_id AS m FROM likes WHERE kind = ? AND target_id = ? ORDER BY member_id = ? DESC, at DESC LIMIT 200", kind, id, c.viewer?.id ?? ""),
    st(c.db, "SELECT likes, guest_likes AS guests FROM counts WHERE kind = ? AND target_id = ?", kind, id),
  );
  const cards = list.length ? await c.roster.cards(list.map((r) => r.m)).catch(() => null) : null;
  const items = list.flatMap(({ m }) => {
    const x = cards?.get(m);
    return x && x.state !== "gone" ? [{ id: x.id, name: x.name, avatar: x.avatar, note: [x.center?.name, x.rankName].filter(Boolean).join("・"), href: x.code ? `/${x.code}` : null }] : [];
  });
  return { items, n: Math.max(0, (sum?.likes ?? 0) + (sum?.guests ?? 0)), guests: Math.max(0, sum?.guests ?? 0) };
}

/** 寫留言、改、刪（可以復原）、置頂；通知被回覆的人、被 @ 的人、這筆教材的分享者。 */
import { COMMENT_MAX, type CommentRow, type CommentSend, GUEST_NAME_MAX, findMarks, iso } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, parse, row, run, st, write } from "../../kernel/db.ts";
import { busy, fail, hmac, newId, notFound } from "../../kernel/http.ts";
import { notified, unnotify } from "../../kernel/notify.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { checkBadges } from "../achieve/uses.ts";
import { fileOwners } from "../locker/spot.ts";
import { knownAt } from "./read.ts";
import { COLS, type Mark, type Raw, type Spot, guestName, isGuest, lessonOf, recount, rowsOf, rules, short, speakersOf, spotOf, talkLink, talkerOf } from "./talk.ts";

const WINDOW = 600_000;
/** 十分鐘最多幾則：一個人、同一個網路的訪客。 */
const PER_ONE = 10;
const PER_NET = 20;
/** 這麼久以內，同一個人在同一個地方又送一模一樣的話＝斷線重送：給他看剛才那一則，不留兩則、不再通知一次。 */
const TWICE_MS = 120_000;

const tidy = (s: unknown): string => String(s ?? "").replace(/\r/g, "").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").replace(/\n{3,}/g, "\n\n").trim();
function bodyOf(v: unknown): string {
  const body = tidy(v);
  if (!body) return fail(400, "empty", "還沒有寫內容");
  return [...body].length > COMMENT_MAX ? fail(400, "too_long", `最多 ${COMMENT_MAX} 個字`) : body;
}
/** 是誰在留言。會員中心沒回答時不可以把會員當成訪客。 */
function meOf(c: Ctx): string {
  if (c.unknown) return busy();
  return talkerOf(c) || fail(400, "no_guest", "這個瀏覽器不能留言，請換一個再試");
}
const SAME = "SELECT x.*, 0 AS likes, 0 AS liked FROM comments x WHERE x.id = ? AND x.status = 'ok'";

/** POST /comments：回送出的那一則和現在幾則。 */
export async function addComment(c: Ctx): Promise<{ row: CommentRow; n: number }> {
  const me = meOf(c);
  const b = await c.body<Partial<CommentSend>>();
  const body = bodyOf(b.body);
  const at = await spotOf(c, b.kind, b.id, b.lesson);
  if (!at.open) return fail(403, "locked", "這裡還不能留言");
  const net = isGuest(me) ? (await hmac(c.env.MEDIA_URL_SECRET || "net", c.ip)).slice(0, 20) : "";
  const since = iso(c.ms - WINDOW);
  const [had, [n], known, twin] = await Promise.all([
    b.parent ? row<Raw>(c.db, SAME, String(b.parent)) : null,
    many<[{ mine: number; net: number }]>(c.db, st(c.db, "SELECT (SELECT COUNT(*) FROM comments WHERE member_id = ?1 AND created_at > ?3) AS mine, (SELECT COUNT(*) FROM comments WHERE net_hash = ?2 AND net_hash <> '' AND created_at > ?3) AS net", me, net, since)).then((r) => r[0]),
    /[@＠]/.test(body) ? knownAt(c, at) : [],
    row<Raw>(c.db, "SELECT x.*, 0 AS likes, 0 AS liked FROM comments x WHERE x.member_id = ? AND x.created_at > ? AND x.kind = ? AND x.target_id = ? AND x.body = ? AND x.status = 'ok' ORDER BY x.created_at DESC LIMIT 1", me, iso(c.ms - TWICE_MS), at.kind, at.id, body),
  ]);
  if ((n?.mine ?? 0) >= PER_ONE || (n?.net ?? 0) >= PER_NET) return fail(429, "slow", "留言太快了，請過幾分鐘再試");
  if (b.parent && (had?.kind !== at.kind || had.target_id !== at.id)) return notFound("要回覆的留言");
  // 回覆「回覆」也掛在同一則主留言下面，只有一層。
  const parent = had ? (had.parent_id ?? had.id) : null;
  const sec = secIn(at, b.sec);
  if (twin && twin.parent_id === parent && twin.at_sec === sec) return sent(c, twin, (await row<{ n: number }>(c.db, "SELECT comments AS n FROM counts WHERE kind = ? AND target_id = ?", at.kind, at.id))?.n);
  const raw: Raw = {
    id: newId("c"), kind: at.kind, target_id: at.id, course_id: at.course?.id ?? null, lesson_id: at.lesson?.id ?? null, parent_id: parent, member_id: me,
    guest_name: isGuest(me) ? [...tidy(b.name).replace(/\n/g, " ")].slice(0, GUEST_NAME_MAX).join("") : "", body, at_sec: sec, mentions_json: JSON.stringify(marksIn(body, known)), pinned_at: null, created_at: c.now, edited_at: null, likes: 0, liked: 0,
  };
  const tell = tellAll(c, at, raw, had?.member_id ?? null, []);
  const done = await c.db.batch<{ n: number }>([insert(c, raw, net), ...tell.list, recount(c, at.kind, at.id)]);
  await tell.wake();
  if (c.viewer) c.after(checkBadges(c, me), "看有沒有新的徽章");
  return sent(c, raw, done.at(-1)!.results[0]?.n);
}
/** 回給他看的那一則（回覆單獨一則時也要列得出來，所以先當成主留言整理）。 */
const sent = async (c: Ctx, r: Raw, n = 0): Promise<{ row: CommentRow; n: number }> =>
  ({ row: (await rowsOf(c, [{ ...r, parent_id: null }])).map((x) => ({ ...x, parent: r.parent_id, can: { ...x.can, pin: x.can.pin && !r.parent_id } }))[0]!, n });
const insert = (c: Ctx, r: Raw, net: string): Stmt =>
  st(
    c.db,
    "INSERT INTO comments (id, kind, target_id, course_id, lesson_id, parent_id, member_id, guest_name, body, at_sec, mentions_json, net_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    r.id, r.kind, r.target_id, r.course_id, r.lesson_id, r.parent_id, r.member_id, r.guest_name, r.body, r.at_sec, r.mentions_json, net, r.created_at,
  );
/** 影片的第幾秒：要在這筆教材的起訖裡面，不然不記。 */
function secIn(at: Spot, sec: unknown): number | null {
  const l = at.lesson;
  if (!l?.media || typeof sec !== "number" || !Number.isFinite(sec)) return null;
  const s = Math.floor(sec);
  return s >= (l.start ?? 0) && (l.end === null || s < l.end) && s < 86_400 ? s : null;
}
function marksIn(body: string, known: readonly Mark[]): Mark[] {
  const by = new Map(known.map((k) => [k.name, k]));
  return [...new Set(findMarks(body, [...by.keys()]).map((m) => m.name))].map((name) => ({ name, ...(by.get(name)!.m ? { m: by.get(name)!.m } : {}), ...(by.get(name)!.p ? { p: by.get(name)!.p } : {}) }));
}

/** 一個人只通知一次：被回覆 > 被 @ > 是分享者（檔案的主人）。自己、訪客不通知；分享者同一筆教材一天併成一則。 */
function tellAll(c: Ctx, at: Spot, r: Raw, repliedTo: string | null, before: readonly string[]): { list: Stmt[]; wake: () => Promise<void> } {
  const used = new Set([r.member_id, ...before]);
  const pick = (ids: readonly (string | null | undefined)[]): string[] => {
    const out = [...new Set(ids)].filter((x): x is string => !!x && !isGuest(x) && !used.has(x));
    out.forEach((x) => used.add(x));
    return out;
  };
  const who = isGuest(r.member_id) ? guestName(r.guest_name) : c.me.name;
  const say = (to: string[], title: string, group: string, type: "comment" | "locker_comment" = "comment") => (to.length ? [notified(c, { type, to, title, body: short(r.body), link: talkLink(at, r.id), group })] : []);
  const all = [
    ...say(pick([repliedTo]), `${who} 回覆了你的留言`, `comment:${r.id}`),
    ...say(pick(parse<Mark[]>(r.mentions_json, []).map((m) => m.m)), `${who} 在留言中提到你`, `comment:${r.id}`),
    // 改內容的時候只通知新標記的人。
    ...(r.edited_at ? [] : say(pick(speakersOf(at.lesson)), `${who} 在你分享的教材留言`, `talk:${at.id}`)),
    ...(r.edited_at || !at.owner ? [] : say(pick([at.owner]), `${who} 在你的「${at.title}」留言`, `talk:file:${at.id}`, "locker_comment")),
  ];
  return { list: all.flatMap((x) => x.list), wake: async () => void (await Promise.all(all.map((x) => x.wake()))) };
}

async function mineOr(c: Ctx, id: string): Promise<{ r: Raw; mine: boolean; boss: boolean }> {
  const me = meOf(c);
  const r = (await row<Raw>(c.db, SAME, id)) ?? notFound("這則留言");
  const cat = await c.catalog();
  const l = lessonOf(cat, r);
  const owner = r.kind === "file" ? (await fileOwners(c, [r.target_id])).get(r.target_id) : undefined;
  return { r, mine: r.member_id === me, boss: rules(c, await c.reach(), l?.course ?? cat.courses.get(r.course_id ?? "") ?? null, l, owner) };
}
/** PUT /comments/:id { body }：只能改自己的。 */
export async function editComment(c: Ctx): Promise<{ row: CommentRow }> {
  const { r, mine } = await mineOr(c, c.params["id"]!);
  if (!mine) return fail(403, "forbidden", "只能改自己的留言");
  const body = bodyOf((await c.body<{ body?: string }>()).body);
  const at = await spotOf(c, r.kind, r.target_id, r.lesson_id);
  const old = parse<Mark[]>(r.mentions_json, []);
  const marks = /[@＠]/.test(body) ? marksIn(body, [...old, ...(await knownAt(c, at))]) : [];
  const now: Raw = { ...r, body, mentions_json: JSON.stringify(marks), edited_at: c.now };
  const tell = tellAll(c, at, now, null, old.flatMap((m) => (m.m ? [m.m] : [])));
  await write(c.db, [st(c.db, "UPDATE comments SET body = ?, mentions_json = ?, edited_at = ? WHERE id = ?", body, now.mentions_json, c.now, r.id), ...tell.list]);
  await tell.wake();
  const [x] = await many<[Raw]>(c.db, st(c.db, `SELECT ${COLS}, COALESCE((SELECT likes + guest_likes FROM counts WHERE kind = 'comment' AND target_id = x.id), 0) AS likes, EXISTS (SELECT 1 FROM likes k WHERE k.kind = 'comment' AND k.target_id = x.id AND k.member_id = ?2) AS liked FROM comments x WHERE x.id = ?1`, r.id, r.member_id));
  return { row: (await rowsOf(c, x.map((y) => ({ ...y, parent_id: null })))).map((y) => ({ ...y, parent: r.parent_id }))[0]! };
}

/** DELETE /comments/:id：連回覆一起。自己的、課程管理者、分享者可以刪；會員可以按「復原」。 */
export async function dropComment(c: Ctx): Promise<{ undo: UndoInfo | null; n: number }> {
  const { r, mine, boss } = await mineOr(c, c.params["id"]!);
  if (!mine && !boss) return fail(403, "forbidden", "不能刪除別人的留言");
  const u = c.viewer ? undoable(c, "social.gone", "已刪除留言", { id: r.id, kind: r.kind, target: r.target_id, at: c.now }) : null;
  const done = await c.db.batch<{ n: number }>([
    st(c.db, "UPDATE comments SET status = 'gone', gone_at = ?2 WHERE (id = ?1 OR parent_id = ?1) AND status = 'ok'", r.id, c.now),
    unnotify(c, `comment:${r.id}`),
    ...(u ? [u.stmt] : []),
    recount(c, r.kind, r.target_id),
  ]);
  return { undo: u?.undo ?? null, n: done.at(-1)!.results[0]?.n ?? 0 };
}
/** 復原：那一次一起刪掉的都回來。 */
export async function undoGone(c: Ctx, d: { id: string; kind: string; target: string; at: string }): Promise<void> {
  await c.db.batch([st(c.db, "UPDATE comments SET status = 'ok', gone_at = NULL WHERE (id = ?1 OR parent_id = ?1) AND status = 'gone' AND gone_at = ?2", d.id, d.at), recount(c, d.kind, d.target)]);
}

/** POST /comments/:id/pin { on }：一個地方最多置頂一則，新的換掉舊的；回覆不能置頂。 */
export async function pinComment(c: Ctx): Promise<{ on: boolean }> {
  const { r, boss } = await mineOr(c, c.params["id"]!);
  if (!boss) return fail(403, "forbidden", "只有分享者和課程管理者可以置頂");
  if (r.parent_id) return fail(400, "bad_pin", "回覆不能置頂");
  const on = (await c.body<{ on?: boolean }>()).on !== false;
  await write(c.db, [
    st(c.db, "UPDATE comments SET pinned_at = NULL, pinned_by = NULL WHERE kind = ? AND target_id = ? AND pinned_at IS NOT NULL", r.kind, r.target_id),
    on && st(c.db, "UPDATE comments SET pinned_at = ?, pinned_by = ? WHERE id = ?", c.now, c.me.id, r.id),
  ]);
  return { on };
}
/** POST /comments/:id/block { on }：之後看不到這個人的留言（按錯可以馬上復原）。 */
export async function blockWriter(c: Ctx): Promise<{ on: boolean }> {
  const r = (await row<{ m: string }>(c.db, "SELECT member_id AS m FROM comments WHERE id = ?", c.params["id"]!)) ?? notFound("這則留言");
  if (r.m === c.me.id) return fail(400, "bad_block", "不能封鎖自己");
  const on = (await c.body<{ on?: boolean }>()).on !== false;
  await run(c.db, on ? "INSERT OR IGNORE INTO comment_blocks (member_id, blocked_id, at) VALUES (?1, ?2, ?3)" : "DELETE FROM comment_blocks WHERE member_id = ?1 AND blocked_id = ?2 AND ?3 <> ''", c.me.id, r.m, c.now);
  return { on };
}
/** POST /shared { kind, id }：分享出去的次數。 */
export async function shared(c: Ctx): Promise<{ ok: true }> {
  const { kind, id } = await c.body<{ kind?: string; id?: string }>();
  if (!kind || !["play", "clip", "course", "series", "brand", "center", "list", "file", "channel"].includes(kind) || typeof id !== "string" || !/^[\w-]{1,80}$/.test(id)) return fail(400, "bad", "少了編號");
  c.after(run(c.db, "INSERT INTO counts (kind, target_id, shares) VALUES (?, ?, 1) ON CONFLICT(kind, target_id) DO UPDATE SET shares = shares + 1", kind, id), "分享加一");
  return { ok: true };
}

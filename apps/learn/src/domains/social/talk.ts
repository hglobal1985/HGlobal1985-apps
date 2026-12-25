/** 留言：留在哪裡、誰能看、誰能刪，和變成畫面要的樣子。全站的留言都經過這裡。 */
import { type Card, type CommentRow, type TalkKind, type TalkWho, clip } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, st } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import type { CourseGate, Reach } from "../catalog/access.ts";
import type { Catalog, Course, Lesson } from "../catalog/types.ts";
import { fileOwners, fileSpot } from "../locker/spot.ts";
import { clipsOf } from "../reels/clips.ts";

/** @ 到的人：名字、會員編號、人物編號（還沒有帳號的上台者只有後面這個）。 */
export type Mark = { name: string; m?: string; p?: string };
export type Raw = {
  id: string;
  kind: TalkKind;
  target_id: string;
  course_id: string | null;
  lesson_id: string | null;
  parent_id: string | null;
  member_id: string;
  guest_name: string;
  body: string;
  at_sec: number | null;
  mentions_json: string;
  pinned_at: string | null;
  created_at: string;
  edited_at: string | null;
  likes: number;
  liked: number;
};
export const COLS = "x.id, x.kind, x.target_id, x.course_id, x.lesson_id, x.parent_id, x.member_id, x.guest_name, x.body, x.at_sec, x.mentions_json, x.pinned_at, x.created_at, x.edited_at";

const GUEST = "guest:";
/** 這個人在留言裡的編號：會員編號，或這台裝置的訪客代號；都沒有是空字串。 */
export const talkerOf = (c: Ctx): string => c.viewer?.id ?? (c.guest ? GUEST + c.guest : "");
export const isGuest = (id: string): boolean => id.startsWith(GUEST);
export const guestName = (name: string): string => `${name || "訪客"}（訪客）`;

/** 留言的地方。lesson＝哪一筆教材（整門課、開場短影音沒有）；owner＝雲端檔案的主人；open＝這個人能不能在這裡看留言、留言。 */
export type Spot = { kind: TalkKind; id: string; lesson: Lesson | null; course: Course | null; owner?: string; title: string; open: boolean };
export async function spotOf(c: Ctx, kind: unknown, id: unknown, lesson?: unknown): Promise<Spot> {
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  if (kind === "course") {
    const x = cat.courses.get(String(id)) ?? notFound("這門課");
    return { kind, id: x.id, lesson: null, course: x, title: x.title, open: g.course(x, true).open };
  }
  if (kind === "clip") {
    const x = (await clipsOf(c)).find((v) => v.id === id) ?? notFound("這支影片");
    return { kind, id: x.id, lesson: null, course: null, title: x.title, open: true };
  }
  if (kind === "file") {
    const x = (await fileSpot(c, String(id))) ?? notFound("這個檔案");
    return { kind, id: x.id, lesson: null, course: null, owner: x.owner, title: x.name, open: x.open };
  }
  const same = cat.plays.get(String(id)) ?? [];
  const l = same.find((v) => v.id === lesson) ?? same.find((v) => readable(g, v)) ?? same[0] ?? notFound("這一筆教材");
  return { kind: "play", id: l.play, lesson: l, course: l.course, title: l.title, open: readable(g, l) };
}
/** 打得開的教材，或是會出現在他短影音裡的，都看得到留言。 */
export const readable = (g: CourseGate, l: Lesson): boolean => g.lesson(l, true).open || g.reel(l);

export const speakersOf = (l: Lesson | null): string[] => (l?.people ?? []).flatMap((p) => (p.person.member ? [p.person.member] : []));
/** 可以刪別人的留言、置頂的人：這門課的管理者、這筆教材的分享者、雲端檔案的主人。 */
export function rules(c: Ctx, reach: Reach, course: Course | null, l: Lesson | null, owner?: string): boolean {
  const me = c.viewer?.id;
  return !!me && (reach.all || me === owner || (!!course && reach.course(course).edit) || speakersOf(l).includes(me));
}
/** 這一則留在哪一筆教材：原本那一筆；移除了就用同一支影片的別筆。 */
export const lessonOf = (cat: Catalog, r: Pick<Raw, "kind" | "lesson_id" | "target_id">): Lesson | null => (r.kind === "play" ? (cat.lessons.get(r.lesson_id ?? "") ?? cat.plays.get(r.target_id)?.[0] ?? null) : null);

/** 留言變成畫面要的樣子；回覆照時間放在主留言下面（舊的在上）。 */
export async function rowsOf(c: Ctx, list: readonly Raw[]): Promise<CommentRow[]> {
  const cat = await c.catalog();
  const reach = await c.reach();
  const owners = await fileOwners(c, list.filter((r) => r.kind === "file").map((r) => r.target_id));
  const marks = new Map(list.map((r) => [r.id, parse<Mark[]>(r.mentions_json, [])]));
  const ids = new Set([...list.map((r) => r.member_id), ...[...marks.values()].flat().map((m) => m.m ?? "")].filter((id) => id && !isGuest(id)));
  const cards = ids.size ? await c.roster.cards([...ids]).catch(() => new Map<string, Card>()) : new Map<string, Card>();
  const me = talkerOf(c);
  const row = (r: Raw): CommentRow => {
    const l = lessonOf(cat, r);
    const course = l?.course ?? cat.courses.get(r.course_id ?? "") ?? null;
    const owner = r.kind === "file" ? owners.get(r.target_id) : undefined;
    const boss = rules(c, reach, course, l, owner);
    const mine = !!me && r.member_id === me;
    return {
      id: r.id, parent: r.parent_id, who: whoOf(cards, r, l, owner), body: r.body,
      marks: marks.get(r.id)!.map((m) => ({ name: m.name, href: hrefOf(cards, m) })), spot: { kind: r.kind, id: r.target_id }, on: placeOf(r, l), sec: secOf(r.at_sec, l),
      at: r.created_at, edited: !!r.edited_at, likes: Math.max(0, r.likes), liked: r.liked === 1 && !!c.viewer, pinned: !!r.pinned_at, mine,
      can: { edit: mine, remove: mine || boss, pin: boss && !r.parent_id, report: !mine && !!c.viewer }, replies: [],
    };
  };
  const all = new Map(list.map((r) => [r.id, row(r)]));
  const top: CommentRow[] = [];
  for (const r of all.values()) (r.parent ? all.get(r.parent)?.replies : top)?.push(r);
  for (const r of top) r.replies.sort((a, b) => (a.at < b.at ? -1 : 1));
  return top;
}
function whoOf(cards: ReadonlyMap<string, Card>, r: Raw, l: Lesson | null, owner?: string): TalkWho {
  if (isGuest(r.member_id)) return { id: null, name: guestName(r.guest_name), avatar: null, center: "", rank: "", badge: null, guest: true, speaker: false, href: null };
  const x = cards.get(r.member_id);
  return { id: r.member_id, name: x?.name ?? "寰宇會員", avatar: x?.avatar ?? null, center: x?.center?.name ?? "", rank: x?.rankName ?? "", badge: x?.badge ?? null, guest: false, speaker: r.member_id === owner || speakersOf(l).includes(r.member_id), href: x?.code ? `/${x.code}` : null };
}
const hrefOf = (cards: ReadonlyMap<string, Card>, m: Mark): string => {
  const code = m.m ? cards.get(m.m)?.code : null;
  return code ? `/${code}` : m.p ? `/person/${m.p}` : "";
};
export const lessonPath = (l: Lesson): string => `${l.course.path}?${l.no ?? `lesson=${encodeURIComponent(l.id)}`}`;
function placeOf(r: Raw, l: Lesson | null): CommentRow["on"] {
  if (r.kind !== "play") return null;
  return l ? { lesson: l.id, title: l.title, path: lessonPath(l), gone: false } : { lesson: "", title: "教材已移除", path: "", gone: true };
}
/** 教材後來改了起訖、那一秒已經不在裡面，就不顯示時間。 */
function secOf(raw: number | null, l: Lesson | null): CommentRow["sec"] {
  if (raw === null || !l) return null;
  const start = l.start ?? 0;
  return raw >= start && (l.end === null || raw < l.end) ? { raw, shown: raw - start } : null;
}

/** 重新數一遍這個地方有幾則：數字永遠和留言對得起來。放在同一個 batch 的最後，讀得到新的數字。 */
export const recount = (c: Ctx, kind: string, id: string): Stmt =>
  st(
    c.db,
    `INSERT INTO counts (kind, target_id, comments) SELECT ?1, ?2, (SELECT COUNT(*) FROM comments WHERE kind = ?1 AND target_id = ?2 AND status = 'ok') WHERE true
     ON CONFLICT(kind, target_id) DO UPDATE SET comments = excluded.comments RETURNING comments AS n`,
    kind, id,
  );
/** 通知點下去要到的地方：完整留言頁，直接捲到那一則。 */
export const talkLink = (at: { course: Course | null; kind: string; id: string }, comment: string): string => (at.course ? `/course/${at.course.no}/comments?focus=${comment}` : `/${at.kind === "file" ? "f" : "reel"}/${at.id}?focus=${comment}`);
export const short = (body: string): string => clip(body.replace(/\s+/g, " "), 100);

/** 課程頁：介紹、教材、上台的人、我看到哪裡、讚和留言的數字，一次全部給（GET /courses/:id）。 */
import { type CoursePage, type DownloadGate, type PageBlock, type PageLesson, type PagePerson, type Seen, solveShut, twDay, videoLink, watchUrl } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, st } from "../../kernel/db.ts";
import { faceOf, facesOf } from "../../kernel/faces.ts";
import { busy, fail, notFound } from "../../kernel/http.ts";
import { type CourseGate, courseCard, lessonRow, placeOf, secondsOf, seriesOf, whosOf } from "../catalog/index.ts";
import type { Catalog, Course, Lesson } from "../catalog/types.ts";
import { shownIn } from "../find/series.ts";
import { reviews } from "../orders/desk.ts";
import { lessonMoved } from "../share/index.ts";
import { rawUrl } from "../locker/raw.ts";
import { youtubeThumb } from "../../kernel/webpage.ts";
import { aroundOf, factsOn } from "./around.ts";
import { matesOf } from "../people/mates.ts";
import { mayRead } from "../speech/readers.ts";
import { isWhole, readySet } from "../speech/store.ts";

/** 從網址打開的一律當成「有連結」（私密連結的課才看得到）；鎖住的照樣給標題、封面和教材名稱，播放時再擋一次。 */
export async function coursePage(c: Ctx): Promise<CoursePage> {
  const cat = await c.catalog();
  const id = c.params["id"]!;
  // 舊的通知、網址用課程號碼（/course/88/comments）。
  const x = cat.courses.get(id) ?? (/^\d+$/.test(id) ? cat.list.find((v) => String(v.no) === id) : undefined);
  if (!x) return notFound("這門課");
  const g = await c.gate();
  const at = g.course(x, true);
  if (at.why === "draft") return fail(404, "not_found", x.status === "archived" ? "這門課已經下架" : "找不到這門課");
  const all = [...x.items, ...x.full];
  const [n, people, reach, judge, ready, where, words, rules] = await Promise.all([numbers(c, x, all), peopleOf(c, cat, g, all), c.reach(), x.needsEnroll && reviews(c, x.id), readySet(c), aroundOf(c, cat, g, x), mayRead(c), c.settings("learn")]);
  const edit = reach.course(x).edit;
  const series = seriesOf(x);
  const info = factsOn(g, x);
  const lessons = all.map((l, i): PageLesson => {
    const s = n.plays.get(l.play);
    const my = n.seen.get(l.play)?.my ?? null;
    const r = lessonRow(g, l, x, g.lesson(l, true));
    return { ...r, files: r.files.map((f) => (n.thumbs.has(f.id) && r.gate.open && !f.look ? { ...f, pic: n.thumbs.get(f.id)! } : f)), people: people.rows[i]!, likes: Math.max(0, s?.likes ?? 0), liked: n.liked.has(l.play), comments: s?.comments ?? 0, my: my && { ...my, done: my.done || (!l.counts && my.pct >= rules.donePct) }, said: isWhole(ready, l), ...(l.asFile ? { asFile: true as const, ...(r.gate.open ? { own: ownOf(g, l) } : {}) } : {}) };
  });
  return {
    card: { ...courseCard(c, g, x, true), who: people.lead(x.lead) },
    up: series && (reach.all || shownIn(series, g, reach, twDay(c.ms)).length > 1) ? `/series/${series.id}` : (placeOf(cat, x)?.path ?? "/find"),
    about: x.about,
    blocks: blocksOf(x),
    lessons,
    full: x.full.map((l) => l.id),
    people: people.list,
    follow: { on: n.on, n: n.subs },
    views: n.views, dates: x.showDates,
    comments: n.comments,
    ...where,
    solve: at.open ? null : solveShut(c.viewer, at.why, info.kinds, g.shape(x).minRankName ?? undefined),
    info,
    now: nowOf(x, lessons, n.seen),
    done: x.learn.filter((l) => n.seen.get(l.play)?.my.done).length,
    can: { edit, materials: reach.materials(x), roster: reach.manages(x) || judge, words },
    moved: movedOf(cat, x),
  };
}

/** Mux 的影片是一段一段串流的，沒有整支的原始檔。 */
const NO_FILE: DownloadGate = { open: false, why: "none", title: "這支影片沒有原始檔可以下載", note: "它放在串流影片庫，可以直接在這裡播放。" };
/** 放在附件的影片、聲音：大按鈕是「開啟影片連結」還是「下載」，他可不可以（杜杜龍 2027-01-01，照 LINE 雲頻道）。 */
function ownOf(g: CourseGate, l: Lesson): PageLesson["own"] {
  const url = l.media && watchUrl(l.media.type, l.media.ref);
  const gate = l.media?.type === "mux" ? NO_FILE : g.own(l, !!url);
  return { kind: url ? "open" : "save", ...(gate.open ? (url ? { url } : {}) : { gate }) };
}
/** 沒有區塊的教材排最前面，再來照區塊的順序；連結別門課的區塊寫清楚從哪裡來。 */
function blocksOf(x: Course): PageBlock[] {
  const loose = x.lessons.filter((l) => !l.block);
  const own = x.blocks.map((b): PageBlock => ({
    id: b.id, no: b.no, title: b.title || b.link?.title || "", seconds: longOf(b.lessons),
    from: b.link && b.link.course !== x ? { title: b.link.course.title, path: b.link.course.path } : null,
    lessons: b.lessons.map((l) => l.id),
  }));
  return [...(loose.length ? [{ id: "", no: null, title: "", seconds: longOf(loose), from: null, lessons: loose.map((l) => l.id) }] : []), ...own.filter((b) => b.lessons.length)];
}
/** 這幾筆加起來多長：同一支影片的起訖有重疊時，重疊的只算一次。 */
function longOf(list: readonly Lesson[]): number {
  const by = new Map<string, [from: number, to: number][]>();
  for (const l of list) {
    const from = l.start ?? 0;
    if (l.media && !l.asFile) by.set(l.media.ref, [...(by.get(l.media.ref) ?? []), [from, from + secondsOf(l)]]);
  }
  let sum = 0;
  for (const parts of by.values()) {
    let end = -1;
    for (const [from, to] of parts.sort((a, b) => a[0] - b[0])) {
      sum += Math.max(0, to - Math.max(from, end));
      end = Math.max(end, to);
    }
  }
  return Math.round(sum);
}
/** 以前分享過的號碼，現在要去別的地方：教材搬到別門課了，或和同一門課的另一支合併了。 */
function movedOf(cat: Catalog, x: Course): Record<string, string> {
  const here = new Set([...x.items, ...x.full].map((l) => l.id));
  const out: Record<string, string> = {};
  for (const [no, id] of x.byNo) {
    const own = x.nos.get(id);
    const to = !here.has(id) ? lessonMoved(cat, x.id, String(no)) : own === no ? null : `${x.path}?${own}`;
    if (to) out[no] = to;
  }
  return out;
}

/** shared＝看完整版（或分段）算進來的，沒有直接打開過。 */
type SeenRow = { my: Seen; at: string; shared: boolean };
/** 打開時先準備好哪一筆：最近看到一半的 > 還沒看的第一筆 > 第一筆。打不開、沒有影音的不算。 */
function nowOf(x: Course, lessons: readonly PageLesson[], seen: ReadonlyMap<string, SeenRow>): string | null {
  const full = new Set(x.full.map((l) => l.id));
  const can = lessons.filter((l) => l.media && !l.asFile && l.gate.open);
  const half = can.filter((l) => l.my && !l.my.done && l.my.pct > 0 && !seen.get(l.play)!.shared).sort((a, b) => (seen.get(b.play)!.at > seen.get(a.play)!.at ? 1 : -1));
  const list = can.filter((l) => !full.has(l.id));
  return (half[0] ?? list.find((l) => !l.my?.done) ?? list[0] ?? can[0])?.id ?? null;
}

type Sum = { likes: number; comments: number };
async function numbers(c: Ctx, x: Course, all: readonly Lesson[]) {
  const me = c.viewer?.id ?? "";
  const plays = JSON.stringify([...new Set(all.map((l) => l.play))]);
  const files = all.flatMap((l) => l.files);
  const [db, seen] = await Promise.all([
    many<[Sum & { id: string }, { id: string }, { n: number; mine: number }, { views: number; comments: number }, { key: string; thumb_key: string }]>(
      c.db,
      st(c.db, "SELECT n.target_id AS id, n.likes + n.guest_likes AS likes, n.comments FROM json_each(?) j CROSS JOIN counts n ON n.kind = 'play' AND n.target_id = j.value", plays),
      st(c.db, "SELECT l.target_id AS id FROM json_each(?) j CROSS JOIN likes l ON l.kind = 'play' AND l.target_id = j.value AND l.member_id = ?", plays, me),
      st(c.db, "SELECT (SELECT COUNT(*) FROM follows WHERE kind = 'course' AND target_id = ?1) AS n, EXISTS (SELECT 1 FROM follows WHERE member_id = ?2 AND kind = 'course' AND target_id = ?1) AS mine", x.id, me),
      st(c.db, "SELECT views, comments FROM counts WHERE kind = 'course' AND target_id = ?", x.id),
      st(c.db, "SELECT key, thumb_key FROM blobs WHERE thumb_key IS NOT NULL AND key IN (SELECT value FROM json_each(?))", JSON.stringify(files.flatMap((f) => f.key ?? []))),
    ),
    me ? seenOf(c, me, plays) : new Map<string, SeenRow>(),
  ]);
  // 檔案的第一頁、照片的縮圖；YouTube 連結用它自己的封面。給不給他看在上面判斷。
  const made = new Map(db[4].map((r) => [r.key, r.thumb_key]));
  const thumbs = new Map<string, string>();
  for (const f of files) {
    const v = f.type === "youtube" && f.url ? videoLink(f.url) : null;
    const pic = v?.type === "youtube" ? youtubeThumb(v.ref) : await rawUrl(c.env, made.get(f.key ?? ""));
    if (pic) thumbs.set(f.id, pic);
  }
  return {
    thumbs,
    plays: new Map<string, Sum>(db[0].map((r) => [r.id, r])), liked: new Set(db[1].map((r) => r.id)),
    on: db[2][0]?.mine === 1, subs: db[2][0]?.n ?? 0, views: db[3][0]?.views ?? 0, comments: db[3][0]?.comments ?? 0, seen,
  };
}
async function seenOf(c: Ctx, me: string, plays: string): Promise<Map<string, SeenRow>> {
  const [r] = await many<[{ id: string; pct: number; pos: number | null; done: number; at: string; shared: number }]>(
    c.watch,
    st(c.watch, "SELECT w.play_id AS id, w.pct, w.pos_sec AS pos, w.done_at IS NOT NULL AS done, w.last_at AS at, w.shared FROM json_each(?) j CROSS JOIN watch w ON w.member_id = ? AND w.play_id = j.value", plays, me),
  );
  return new Map(r.map((x) => [x.id, { my: { pct: x.pct, pos: x.pos, done: x.done === 1 }, at: x.at, shared: x.shared === 1 }]));
}

/** 上台的人：獎銜寫當時的，沒記的補現在的；照片全站同一種挑法（kernel/faces.ts）。會員中心沒回答時照樣出來，只是少了頭像和中心。 */
async function peopleOf(c: Ctx, cat: Catalog, g: CourseGate, all: readonly Lesson[]) {
  const every = all.flatMap((l) => l.people);
  const persons = new Map(every.map((p) => [p.person.id, p.person]));
  const [who, faces, mates] = await Promise.all([whosOf(c, g, every), facesOf(c), matesOf(c, cat, [...persons.values()])]);
  let i = 0;
  const rows = all.map((l) => l.people.map(() => who[i++]!));
  const list = [...persons.values()].map((p): PagePerson => {
    const card = mates.cards.get(p.id);
    const first = who[every.findIndex((s) => s.person === p)]!;
    return {
      ...first, avatar: faceOf(faces, card, p.id), center: (p.member && card?.center?.name) || "",
      href: card?.code ? `/${card.code}` : p.code ? `/${p.code}` : `/person/${p.id}`, spouse: mates.spouse.get(p.id) ?? null,
    };
  });
  return { rows, list, lead: (l: Lesson | null) => (l && rows[all.indexOf(l)]?.[0]) ?? null };
}

/** 教材打得開才往下做；打不開把原因講清楚（沒登入 401、沒有權限 403、會員中心沒回答 503）。 */
export function openLesson(cat: Catalog, g: CourseGate, id: string): Lesson {
  const l = cat.lessons.get(id);
  if (!l) return notFound("這一筆教材");
  const r = g.lesson(l, true);
  if (r.open) return l;
  if (r.why === "draft") return notFound("這一筆教材");
  if (r.why === "busy") return busy();
  return fail(r.why === "login" ? 401 : 403, r.why === "login" ? "login_required" : "locked", r.text);
}

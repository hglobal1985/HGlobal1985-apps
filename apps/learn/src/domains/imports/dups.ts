/**
 * 重複的影片（杜杜龍 2026-12-23：照樣上架，後台列出來，由他決定要不要合併、留哪一邊）。
 * 哪些算同一支：
 *  ① 同一支影片、同一段，放在不同的卡（同一張卡把一支影片切成好幾段的不算）。
 *  ② 同一個檔案在 YouTube 傳了兩次：片長差 1 秒內，而且 YouTube 自動截的三張畫面完全一樣；標題也一樣的，三張的大小差 1% 內就算。
 *  ③ 有一支是乾淨世界的（沒有自動截圖）：片長差 1 秒內而且標題一樣；和 YouTube 比時，一個包含另一個就算（至少 6 個字）。
 * 只有標題一樣、只有片長一樣都不算（每月的表揚大會、每週的對焦會）。
 */
import { type DupDone, type DupPair, type DupSide, type DupView, type LessonDoc, type MediaInfo, type SyncMark, studioId, videoLink } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type Job, enqueue } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { loadCourse } from "../studio/load.ts";
import { type Change, publish, undoPublish } from "../studio/publish.ts";
import { movePlay } from "../studio/save.ts";
import { marksStmt } from "./sync.ts";

type Why = DupPair["why"];
type Print = { id: string; title: string; seconds: number; stills: string | null };
const key = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** 標題一樣：去掉標點、空白後相同，或一個是另一個的開頭（至少 8 個字）。 */
export function sameTitle(a: string, b: string): boolean {
  const [x, y] = [key(a), key(b)].sort((p, q) => p.length - q.length) as [string, string];
  return !!x && (x === y || (x.length >= 8 && y.startsWith(x)));
}
/** 有乾淨世界的影片時比標題；cross＝另一支是 YouTube。 */
export function sameGjTitle(a: string, b: string, cross: boolean): boolean {
  const [x, y] = [key(a), key(b)].sort((p, q) => p.length - q.length) as [string, string];
  return x.length >= 4 && (x === y || (cross && x.length >= 6 && y.includes(x)));
}
/** 三張畫面（「大小:指紋」用逗號分開）是不是同一支；titles＝標題也一樣，重新壓縮過的也認得。 */
export function sameStills(a: string | null, b: string | null, titles: boolean): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const size = (s: string) => s.split(",").map((x) => Number(x.split(":")[0]));
  const [x, y] = [size(a), size(b)];
  return titles && x.length === y.length && x.every((n, i) => Math.abs(n - y[i]!) <= 0.01 * Math.max(n, y[i]!));
}
/** YouTube 自動截的三張（片長 1/4、1/2、3/4 的地方）；還沒有就回 null，下次再讀。 */
async function readStills(ref: string): Promise<string | null> {
  const got = await Promise.all(
    [1, 2, 3].map(async (n) => {
      const res = await net.fetch(`https://i.ytimg.com/vi/${ref}/hq${n}.jpg`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!res?.ok) return "";
      const data = await res.arrayBuffer();
      const h = new Uint8Array(await crypto.subtle.digest("SHA-1", data));
      return `${data.byteLength}:${[...h.slice(0, 8)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    }),
  );
  return got.every(Boolean) ? got.join(",") : null;
}

/** 這筆教材播的是哪支影片（在網站上播的，或存成 YouTube、乾淨世界連結的）；不是影片回 null。 */
export function videoOf(l: Lesson): string | null {
  if (l.media) return l.media.type === "youtube" || l.media.type === "gj" ? l.media.id : null;
  const v = videoLink(l.files.find((f) => f.main)?.url ?? "");
  return v?.type === "youtube" ? `yt:${v.ref}` : v?.type === "gj" ? `gj:${v.ref}` : null;
}
const pairId = (a: string, b: string): string => [a, b].sort().join("|");
/** 一次最多向 YouTube 補讀幾支影片的畫面。 */
const READS = 40;

/** 全站找一次；讀過的畫面記在 media 表，之後不再讀。回現在還有幾對等決定。 */
export async function scanDups(b: Base): Promise<{ open: number; fresh: number; left: number }> {
  const cat = await b.catalog();
  const uses = new Map<string, Lesson[]>();
  for (const l of [...cat.lessons.values()].sort((x, y) => x.course.no - y.course.no || x.pos - y.pos)) {
    const v = l.isFull ? null : videoOf(l);
    if (v) uses.set(v, [...(uses.get(v) ?? []), l]);
  }
  const pairs = new Map<string, { a: string; b: string; why: Why }>();
  const add = (x: Lesson, y: Lesson, why: Why) => void (x !== y && !pairs.has(pairId(x.id, y.id)) && pairs.set(pairId(x.id, y.id), { a: x.id, b: y.id, why }));
  const cut = (l: Lesson) => `${l.start ?? ""}-${l.end ?? ""}`;
  for (const list of uses.values()) {
    const first = new Map<string, Lesson>();
    for (const l of list) {
      const one = first.get(cut(l));
      if (!one) first.set(cut(l), l);
      else if (one.course !== l.course) add(one, l, "same");
    }
  }
  const prints = (await rows<Print>(b.db, "SELECT id, title, seconds, stills_json AS stills FROM media WHERE id IN (SELECT value FROM json_each(?)) AND seconds > 0 ORDER BY seconds", JSON.stringify([...uses.keys()])));
  const near: { x: Print; y: Print; alike: boolean }[] = [];
  const both = (x: Print, y: Print, why: Why) => {
    for (const l of uses.get(x.id)!) {
      const m = uses.get(y.id)!.find((z) => cut(z) === cut(l));
      if (m) return add(l, m, why);
    }
  };
  for (let i = 0; i < prints.length; i++)
    for (let j = i + 1; j < prints.length && prints[j]!.seconds - prints[i]!.seconds <= 1; j++) {
      const [x, y] = [prints[i]!, prints[j]!];
      const gj = [x, y].filter((p) => p.id.startsWith("gj:")).length;
      if (gj) sameGjTitle(x.title, y.title, gj === 1) && both(x, y, "title");
      else near.push({ x, y, alike: sameTitle(x.title, y.title) });
    }
  // 還沒讀過畫面的：標題一樣的先讀，其他的隨機排（讀不到的才不會每次都卡在最前面）。
  const want = new Map<Print, number>();
  for (const n of near) for (const p of [n.x, n.y]) if (!p.stills) want.set(p, Math.min(want.get(p) ?? 9, (n.alike ? 0 : 2) + Math.random()));
  const todo = [...want].sort((p, q) => p[1] - q[1]).slice(0, READS).map(([p]) => p);
  for (let i = 0; i < todo.length; i += 8) await Promise.all(todo.slice(i, i + 8).map(async (p) => void (p.stills = await readStills(p.id.slice(3)))));
  const learned = todo.filter((p) => p.stills).map((p) => ({ id: p.id, s: p.stills }));
  for (const n of near) if (sameStills(n.x.stills, n.y.stills, n.alike)) both(n.x, n.y, "stills");

  const had = new Map((await rows<{ id: string; state: string }>(b.db, "SELECT id, state FROM dups")).map((r) => [r.id, r.state]));
  const fresh = [...pairs].filter(([id]) => !had.has(id)).map(([id, p]) => ({ id, ...p }));
  const gone = [...had].filter(([id, state]) => state === "open" && !pairs.has(id)).map(([id]) => id);
  await write(b.db, [
    learned.length > 0 && st(b.db, "UPDATE media SET stills_json = (SELECT v.value ->> 's' FROM json_each(?1) v WHERE v.value ->> 'id' = media.id) WHERE id IN (SELECT value ->> 'id' FROM json_each(?1))", JSON.stringify(learned)),
    fresh.length > 0 && st(b.db, "INSERT OR IGNORE INTO dups (id, a, b, why, created_at) SELECT value ->> 'id', value ->> 'a', value ->> 'b', value ->> 'why', ? FROM json_each(?)", b.now, JSON.stringify(fresh)),
    gone.length > 0 && st(b.db, "DELETE FROM dups WHERE state = 'open' AND id IN (SELECT value FROM json_each(?))", JSON.stringify(gone)),
  ]);
  const open = [...had].filter(([id, state]) => state === "open" && pairs.has(id)).length + fresh.length;
  return { open, fresh: fresh.length, left: want.size - learned.length };
}

type Row = { id: string; a: string; b: string; why: Why; state: string; note: string; created_at: string; decided_at: string | null };
export async function openPairs(b: Base, cat: Catalog): Promise<{ r: Row; a: Lesson; b: Lesson }[]> {
  const list = await rows<Row>(b.db, "SELECT * FROM dups WHERE state = 'open' ORDER BY created_at DESC LIMIT 300");
  return list.flatMap((r) => (cat.lessons.has(r.a) && cat.lessons.has(r.b) ? [{ r, a: cat.lessons.get(r.a)!, b: cat.lessons.get(r.b)! }] : []));
}
export async function dupView(c: Ctx): Promise<DupView> {
  c.fresh = true;
  const cat = await c.catalog();
  const open = await openPairs(c, cat);
  const all = open.flatMap((p) => [p.a, p.b]);
  const [counts, media, done] = await Promise.all([
    rows<{ id: string; likes: number; comments: number }>(c.db, "SELECT target_id AS id, likes + guest_likes AS likes, comments FROM counts WHERE kind = 'play' AND target_id IN (SELECT value FROM json_each(?))", JSON.stringify(all.map((l) => l.play))),
    rows<{ id: string; title: string; seconds: number; poster: string | null }>(c.db, "SELECT id, title, seconds, poster FROM media WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(all.map(videoOf))),
    rows<Row>(c.db, "SELECT * FROM dups WHERE state <> 'open' ORDER BY decided_at DESC LIMIT 30"),
  ]);
  const [n, m] = [new Map(counts.map((r) => [r.id, r])), new Map(media.map((r) => [r.id, r]))];
  const side = (l: Lesson): DupSide => {
    const id = videoOf(l)!;
    const [type, ref] = [id.startsWith("gj:") ? "gj" : "youtube", id.slice(3)] as const;
    const info: MediaInfo = l.media ? { ...l.media, title: m.get(id)?.title ?? "", dead: l.media.dead ? "打不開了" : null } : { id, type, ref, seconds: m.get(id)?.seconds ?? 0, ratio: null, title: m.get(id)?.title ?? "", poster: m.get(id)?.poster ?? null, hls: null, dead: null };
    return { id: l.id, title: l.title, course: { id: l.course.id, title: l.course.title, path: l.course.path }, media: info, on: l.on, people: l.people.map((p) => p.person.name), likes: n.get(l.play)?.likes ?? 0, comments: n.get(l.play)?.comments ?? 0, files: l.files.filter((f) => !f.main || !!l.media).length };
  };
  return {
    open: open.map(({ r, a, b }) => ({ id: r.id, why: r.why, at: r.created_at, a: side(a), b: side(b) })),
    done: done.map((r): DupDone => ({ id: r.id, note: r.note, at: r.decided_at ?? r.created_at, both: r.state === "both" })),
  };
}

/** 保留的那一筆沒填的（分享人、日期）用移除的那一筆補上；它的附件也一起帶過來。 */
function filled(keep: LessonDoc, drop: LessonDoc): LessonDoc {
  const have = new Set(keep.files.map((f) => f.key ?? f.url));
  const more = drop.files.filter((f) => !f.main && !have.has(f.key ?? f.url)).map((f) => ({ ...f, id: studioId("f") }));
  return { ...keep, people: keep.people.length ? keep.people : drop.people, on: keep.on ?? drop.on, files: more.length ? [...keep.files, ...more] : keep.files };
}
type Undo = { id: string; list: { course: string; ver: number }[]; course: string; ref: string; had: SyncMark | null };
/** 決定一對。a、b＝留那一邊、另一邊移除；both＝兩邊都留，以後不再問；undo＝把「兩邊都留」改回來再決定。 */
export async function decideDup(c: Ctx, id: string, keep: string): Promise<{ undo: UndoInfo | null }> {
  const r = (await row<Row>(c.db, "SELECT * FROM dups WHERE id = ?", id)) ?? notFound("這一對影片");
  if (keep === "undo") {
    if (!(await run(c.db, "UPDATE dups SET state = 'open', note = '', decided_at = NULL, by_id = '' WHERE id = ? AND state = 'both'", id))) return fail(409, "decided", "這一對已經合併了，要復原請到那張卡的「舊版本」");
    return { undo: null };
  }
  if (r.state !== "open") return fail(409, "decided", "這一對已經決定過了");
  if (keep !== "a" && keep !== "b" && keep !== "both") return fail(400, "bad_request", "請選要留哪一邊");
  c.fresh = true;
  const cat = await c.catalog();
  const [a, b] = [cat.lessons.get(r.a), cat.lessons.get(r.b)];
  if (!a || !b) return (await run(c.db, "DELETE FROM dups WHERE id = ?", id)), fail(409, "gone", "其中一筆已經刪掉了，不用再決定");
  const name = (l: Lesson) => `「${l.course.title}」的「${l.title}」`;
  if (keep === "both") {
    await run(c.db, "UPDATE dups SET state = 'both', note = ?, decided_at = ?, by_id = ? WHERE id = ? AND state = 'open'", `${name(a)}和${name(b)}都留著`, c.now, c.me.id, id);
    return { undo: null };
  }
  const [k, d] = keep === "a" ? [a, b] : [b, a];
  const note = `留下${name(k)}，移除${name(d)}`;
  const old = (await loadCourse(c, d.course.id))?.doc.lessons[d.id] ?? notFound("這筆教材");
  const drop = (doc: { order: string[]; lessons: Record<string, LessonDoc> }) => ({ order: doc.order.filter((x) => x !== d.id), lessons: Object.fromEntries(Object.entries(doc.lessons).filter(([x]) => x !== d.id)) });
  const fill = (lessons: Record<string, LessonDoc>) => (lessons[k.id] ? { ...lessons, [k.id]: filled(lessons[k.id]!, old) } : lessons);
  const one = k.course === d.course;
  const changes: Change[] = [
    { id: d.course.id, as: "server", quiet: true, note: "移除重複的影片", make: (cur) => { const x = drop(cur!.doc); return { doc: { ...cur!.doc, order: x.order, lessons: one ? fill(x.lessons) : x.lessons } }; } },
    ...(one ? [] : [{ id: k.course.id, as: "server", quiet: true, note: "合併重複的影片", make: (cur) => ({ doc: { ...cur!.doc, lessons: fill(cur!.doc.lessons) } }) } satisfies Change]),
  ];
  const ref = videoOf(d)!;
  const had = await row<SyncMark>(c.db, "SELECT ref, lesson_id AS lesson, name FROM sync_items WHERE course_id = ? AND ref = ?", d.course.id, ref);
  // 決定不要的那一支記成「不要的」，之後自動檢查播放清單也不會再加回來。
  const { done } = await publish(c, changes, "已合併", [
    st(c.db, "UPDATE dups SET state = ?, note = ?, decided_at = ?, by_id = ? WHERE id = ? AND state = 'open'", keep, note, c.now, c.me.id, id),
    marksStmt(c, d.course.id, "", [{ ref, lesson: null, name: "" }])!,
  ]);
  const data: Undo = { id, list: done.filter((x) => x.changed).map((x) => ({ course: x.id, ver: x.ver })), course: d.course.id, ref, had };
  const back = undoable(c, "imports.dup", "已合併，另一支移除了", data);
  await write(c.db, [back.stmt, st(c.db, "DELETE FROM dups WHERE state = 'open' AND (a = ?1 OR b = ?1)", d.id)]);
  // 讚、留言、看到哪裡：過了可以復原的時間再搬，復原時才不會少東西。
  await enqueue(c, { kind: "imports.merge", key: `merge:${id}:${keep}`, delay: 660, payload: { id, from: { lesson: d.id, play: d.play, course: d.course.id }, to: { lesson: k.id, play: k.play, course: k.course.id } } satisfies Merge });
  return { undo: back.undo };
}
export async function undoDup(c: Ctx, x: Undo): Promise<void> {
  await undoPublish(c, { list: x.list });
  await write(c.db, [
    st(c.db, "UPDATE dups SET state = 'open', note = '', decided_at = NULL, by_id = '' WHERE id = ?", x.id),
    x.had ? marksStmt(c, x.course, "", [x.had]) : st(c.db, "DELETE FROM sync_items WHERE course_id = ? AND ref = ?", x.course, x.ref),
  ]);
}

type Spot = { lesson: string; play: string; course: string };
export type Merge = { id: string; from: Spot; to: Spot };
/** 合併定案後，把移除那一支的讚、留言、看到哪裡、我的清單、舊的分享網址都接到留下的那一支。 */
export async function mergePlays(j: Job, x: Merge): Promise<{ note: string }> {
  const cat = await j.catalog();
  if (cat.lessons.has(x.from.lesson) || !cat.lessons.has(x.to.lesson)) return { note: "已經復原，不用搬" };
  const list: Stmt[] = [
    st(j.db, "UPDATE OR IGNORE list_items SET ref = ?, on_course = ? WHERE kind = 'lesson' AND ref = ?", x.to.lesson, x.to.course, x.from.lesson),
    st(j.db, "DELETE FROM list_items WHERE kind = 'lesson' AND ref = ?", x.from.lesson),
    st(j.db, "UPDATE reel_codes SET lesson_id = ? WHERE lesson_id = ?", x.to.lesson, x.from.lesson),
    st(j.db, "UPDATE OR IGNORE share_nos SET target_id = ? WHERE course_id = ? AND kind = 'l' AND target_id = ?", x.to.lesson, x.from.course, x.from.lesson),
  ];
  // 同一支影片本來就共用一份；別的卡還在用那一份的也不能搬走。
  const alone = x.from.play !== x.to.play && !cat.plays.get(x.from.play)?.length;
  if (alone) list.push(...movePlay(j, x.from.play, x.to.play));
  // 分享編號也在目錄裡：不說一聲，舊網址要等下次有人改課程才會轉過去。
  await write(j.db, [...list, bump(j.db, "catalog")]);
  if (alone)
    await j.watch.batch([
      st(
        j.watch,
        `INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at)
         SELECT member_id, ?1, ?2, ?3, cells, pct, pos_sec, seconds, done_at, first_at, last_at FROM watch WHERE course_id = ?4 AND play_id = ?5
         ON CONFLICT(member_id, play_id) DO UPDATE SET cells = CASE WHEN excluded.pct > pct THEN excluded.cells ELSE cells END, pct = MAX(pct, excluded.pct), pos_sec = CASE WHEN excluded.last_at > last_at THEN excluded.pos_sec ELSE pos_sec END,
           seconds = seconds + excluded.seconds, done_at = COALESCE(done_at, excluded.done_at), first_at = MIN(first_at, excluded.first_at), last_at = MAX(last_at, excluded.last_at)`,
        x.to.play, x.to.lesson, x.to.course, x.from.course, x.from.play,
      ),
      st(j.watch, "DELETE FROM watch WHERE course_id = ? AND play_id = ?", x.from.course, x.from.play),
    ]);
  return { note: alone ? "互動紀錄已經接過去" : "同一份紀錄，不用搬" };
}

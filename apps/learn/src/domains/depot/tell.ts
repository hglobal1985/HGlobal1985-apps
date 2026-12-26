/**
 * 訂閱的標籤有新檔案：直接放進來的十分鐘後說（工作 depot.tell），課程裡的跟著「有新內容」那一則一起算（studio/tell.ts）。
 * 只通知看得到的人；放檔案的人自己不通知；一個人同一批只收一則；同一個標籤一天併成一則。
 */
import { DEPOT, twDay } from "../../shared.ts";
import { viewerOf } from "../../../../../packages/member-kit/src/session.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { notified } from "../../kernel/notify.ts";
import { ranksOf } from "../../kernel/org.ts";
import { CourseGate, reachOf } from "../catalog/access.ts";
import { eyesFor } from "../locker/see.ts";
import { type Item, type Shelf, shelfOf } from "./items.ts";

type Say = { list: Stmt[]; wake: () => Promise<void> };
/** list＝新的檔案（by＝放的人）；skip＝這一批已經收過別的通知的人，發過的會加進去。 */
export async function newFiles(b: Base, s: Shelf, list: readonly { x: Item; by: string }[], skip: Set<string>): Promise<Say[]> {
  const nos = [...new Set(list.flatMap(({ x }) => [...x.tags]))];
  const tags = nos.flatMap((no) => s.tags.at(no) ?? []);
  if (!tags.length) return [];
  const want = tags.map((t): [string, string, number] => (t.kind === "brand" ? ["brand", t.ref, t.no] : ["tag", String(t.no), t.no]));
  const subs = await rows<{ no: number; member_id: string }>(
    b.db, "SELECT json_extract(j.value, '$[2]') AS no, f.member_id FROM json_each(?) j CROSS JOIN follows f ON f.kind = json_extract(j.value, '$[0]') AND f.target_id = json_extract(j.value, '$[1]') LIMIT 5000", JSON.stringify(want),
  );
  const members = [...new Set(subs.map((x) => x.member_id))].filter((m) => !skip.has(m));
  if (!members.length) return [];
  const sees = await seeing(b, s, list.map((x) => x.x), members);
  const out: Say[] = [];
  for (const t of tags) {
    const mine = list.filter(({ x }) => x.tags.has(t.no));
    const to = subs.filter((x) => x.no === t.no && !skip.has(x.member_id)).map((x) => x.member_id);
    // 每個人看得到的可能不一樣：看得到一樣多的一起發。
    const by = new Map<string, { files: Item[]; to: string[] }>();
    for (const m of to) {
      const files = mine.filter(({ x, by: maker }) => maker !== m && sees(m, x)).map(({ x }) => x);
      if (!files.length) continue;
      const k = files.map((x) => x.id).join();
      if (!by.has(k)) by.set(k, { files, to: [] });
      by.get(k)!.to.push(m);
      skip.add(m);
    }
    for (const g of by.values())
      out.push(notified(b, { type: "brand_new", to: g.to, title: `「${t.name}」有新檔案`, body: g.files.slice(0, 5).map((x) => x.name).join("、") + (g.files.length > 5 ? ` 等 ${g.files.length} 個` : ""), link: t.path, group: `depot:${t.no}:${twDay(b.ms)}`, add: true }));
  }
  return out;
}
/** 這幾位各自看不看得到。課程的問課程規則，直接放進來的問雲端檔案那一套；查不到名片的當作看不到。 */
async function seeing(b: Base, s: Shelf, files: readonly Item[], members: readonly string[]): Promise<(member: string, x: Item) => boolean> {
  const [cards, audience, topics, ranks, joined] = await Promise.all([
    b.roster.cards(members), b.settings("audience"), b.settings("topics"), ranksOf(b),
    rows<{ member_id: string; course_id: string }>(b.db, "SELECT e.member_id, e.course_id FROM json_each(?) j CROSS JOIN enrollments e ON e.member_id = j.value WHERE e.state = 'ok'", JSON.stringify(members)),
  ]);
  const own = files.flatMap((x) => x.own ?? []);
  const who = new Map<string, { gate: CourseGate; can: (x: Item) => boolean }>();
  for (const m of members) {
    const card = cards.get(m);
    if (!card) continue;
    const viewer = viewerOf("tell", { card, needsSetup: false, waiting: [], badgeSet: null });
    const eyes = await eyesFor(b, { viewer }, own);
    who.set(m, {
      gate: new CourseGate({ viewer, reach: reachOf(s.cat, viewer, b.now), cat: s.cat, audience, topics, ranks, enrolled: new Set(joined.filter((x) => x.member_id === m).map((x) => x.course_id)), pending: new Set(), started: new Set() }),
      can: (x) => !!x.own && eyes.can(x.own),
    });
  }
  return (m, x) => {
    const w = who.get(m);
    return !!w && (x.own ? w.can(x) : x.uses.some((u) => w.gate.lesson(u.l).open));
  };
}

/** 工作 depot.tell：直接放進來、還沒說過的（只有管理員看得到的不說）。 */
export async function tellOwn(j: Job): Promise<JobOut> {
  const list = await rows<{ id: string; by_id: string }>(j.db, "SELECT id, by_id FROM locker_files WHERE owner_id = ? AND told = 0 AND deleted_at IS NULL AND level <> 'private' LIMIT 500", DEPOT);
  if (!list.length) return { note: "沒有新的檔案" };
  const s = await shelfOf(j);
  const says = await newFiles(j, s, list.flatMap((r) => (s.byId.has(r.id) ? [{ x: s.byId.get(r.id)!, by: r.by_id }] : [])), new Set());
  const did = await write(j.db, [...says.flatMap((x) => x.list), st(j.db, "UPDATE locker_files SET told = 1 WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(list.map((x) => x.id)))]);
  for (const x of says) await x.wake();
  return { note: `${list.length} 個新檔案、${did.length ? says.length : 0} 則通知` };
}
/** 課程剛發布：這門課裡新加的檔案。born＝剛上架，全部都算新的；since＝從什麼時候開始算。 */
export async function newInCourse(b: Base, course: string, by: string, o: { born: boolean; since: string }, skip: Set<string>): Promise<Say[]> {
  const s = await shelfOf(b);
  const list = s.items.filter((x) => x.uses.some((u) => u.l.course.id === course && (o.born || u.f.at >= o.since)));
  return list.length ? newFiles(b, s, list.map((x) => ({ x, by })), skip) : [];
}

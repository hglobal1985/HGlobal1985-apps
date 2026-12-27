/**
 * 有新內容時通知：發布十分鐘後才發（剛發布常常馬上又改，併成一則），同一張卡六小時內不再發。
 * 新的卡 → 訂閱這個中心、這個系列的人；新教材 → 報名過的、訂閱這張卡或這個系列的人；日期地點改了 → 報名過的人。
 * 有新檔案 → 訂閱那個品牌、分類的人（課程檔案下載的標籤）。
 * 每個人只會收到一則；看不到的（私密連結、沒有開放給他的身分）不通知；改的人自己不通知。
 */
import { iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, write } from "../../kernel/db.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { notified } from "../../kernel/notify.ts";
import { gatesOf } from "../catalog/access.ts";
import type { Course } from "../catalog/types.ts";
import { seriesOf } from "../catalog/where.ts";
import { newInCourse } from "../depot/tell.ts";
import type { Loaded } from "./load.ts";

type News = { id: string; by: string; /** 剛上架。 */ born: boolean; added: number; /** 日期、地點改了。 */ moved: boolean; /** 這次放了新檔案：從什麼時候算起；沒有是空白。 */ files: string };
const WAIT = 600;
const QUIET = 6 * 3_600_000;

export async function tellLater(b: Base & { me: { id: string } }, id: string, before: Loaded | null, added: number): Promise<void> {
  const cat = await b.catalog();
  const c = cat.courses.get(id);
  if (!c || c.status !== "published" || c.scope === "link_login" || c.scope === "link_guest") return;
  const was = before?.doc.course;
  const born = !was || was.status !== "published";
  const moved = !!was && !born && c.kind === "course" && [was.starts !== c.starts, was.ends !== c.ends, !c.noLocation && was.location !== c.location].some(Boolean);
  const files = c.lessons.some((l) => l.files.some((f) => f.kind === "file" && f.key && f.at >= b.now)) ? b.now : "";
  if (!born && !added && !moved && !files) return;
  // 還在等的那一則併進來，不要把「有新教材」蓋成「日期改了」。
  const had = await row<{ payload_json: string }>(b.db, "SELECT payload_json FROM jobs WHERE key = ? AND status = 'wait'", `tell:${id}`);
  const old = had ? (JSON.parse(had.payload_json) as News) : null;
  const news: News = { id, by: b.me.id, born: born || !!old?.born, added: added + (old?.added ?? 0), moved: moved || !!old?.moved, files: old?.files || files };
  await enqueue(b, { kind: "studio.tell", key: `tell:${id}`, payload: news, delay: WAIT });
}

const clean = (s: string): string => s.replace(/\s+/g, " ").trim();
export async function tell(j: Job, news: News): Promise<JobOut> {
  const cat = await j.catalog();
  const c = cat.courses.get(news.id);
  if (!c || c.status !== "published" || c.scope === "link_login" || c.scope === "link_guest") return { note: "已經下架或改成私密，不通知" };
  const told = await row<{ told_at: string | null }>(j.db, "SELECT told_at FROM courses WHERE id = ?", c.id);
  // 只有「新教材」要等六小時；剛上架、日期地點改了，晚了就沒有意義。
  const wait = told?.told_at ? Date.parse(told.told_at) + QUIET - Date.now() : 0;
  if (wait > 0 && !news.born && !news.moved && news.added) return { again: Math.ceil(wait / 1000), note: "六小時內通知過了，晚一點再發" };

  const [follow, enrolled] = await Promise.all([
    rows<{ member_id: string; kind: string }>(j.db, "SELECT member_id, kind FROM follows WHERE (kind = 'course' AND target_id = ?1) OR (kind = 'series' AND target_id = ?2) OR (kind = 'center' AND target_id IN (SELECT value FROM json_each(?3)))", c.id, c.series?.id ?? "", JSON.stringify(c.hosts.map((h) => h.unit ?? ""))),
    c.kind === "course" ? rows<{ member_id: string }>(j.db, "SELECT member_id FROM enrollments WHERE course_id = ? AND state = 'ok'", c.id) : [],
  ]);
  const seen = new Set([news.by]);
  const pick = (list: string[]) => list.filter((m) => !seen.has(m) && seen.add(m));
  // 訂閱的人自己看不到這張卡（身分、範圍），就不說有新的；報名過的人照樣說。
  const gates = await gatesOf(j, [...new Set(follow.map((f) => f.member_id))]);
  const by = (kind: string) => follow.filter((f) => f.kind === kind && gates.get(f.member_id)?.course(c).see).map((f) => f.member_id);
  const what = clean(c.title);
  const list = [];
  if (news.born) {
    const center = c.hosts.find((h) => h.unit)?.name;
    const kind = c.kind === "list" ? "教材" : "課程";
    list.push(notified(j, { type: "course_new", to: pick(by("center")), title: `${center ?? "你訂閱的中心"}有新${kind}`, body: what, link: c.path, group: `course-new:${c.id}`, once: true }));
    list.push(notified(j, { type: "course_new", to: pick([...by("series"), ...by("course")]), title: `「${seriesOf(c)?.title ?? what}」有新${kind}`, body: what, link: c.path, group: `course-new:${c.id}`, once: true }));
  } else {
    const mine = enrolled.map((r) => r.member_id);
    if (news.moved) list.push(notified(j, { type: "course_update", to: pick(mine), title: `「${what}」的時間或地點改了`, body: whenWhere(c), link: c.path, group: `course:${c.id}` }));
    if (news.added) list.push(notified(j, { type: "course_update", to: pick([...mine, ...by("course"), ...by("series")]), title: `「${what}」有新教材`, body: `新增了 ${news.added} 筆`, link: c.path, group: `course:${c.id}`, hours: 6 }));
  }
  const course = list.length;
  // 訂閱標籤（品牌、分類）的人：上面已經收到一則的就不再說。
  if (news.born || news.files) list.push(...(await newInCourse(j, c.id, news.by, { born: news.born, since: news.files }, seen)));
  const did = (await write(j.db, list.flatMap((x) => x.list))).reduce((x, y) => x + y, 0);
  for (const x of list) await x.wake();
  if (course) await run(j.db, "UPDATE courses SET told_at = ? WHERE id = ?", iso(Date.now()), c.id);
  return { note: `通知 ${did} 位` };
}
const whenWhere = (c: Course): string => [c.starts ? (c.ends ? `${c.starts} 到 ${c.ends}` : c.starts) : "", c.online ? "線上" : c.place].filter(Boolean).join("・");

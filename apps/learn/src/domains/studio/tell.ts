/**
 * 有新內容時通知：發布十分鐘後才發（剛發布常常馬上又改，併成一則），同一張卡六小時內不再發。
 * 新的卡 → 訂閱這個中心、這個系列的人；新教材 → 報名過的、訂閱這張卡或這個系列的人；日期地點改了 → 報名過的人。
 * 每個人只會收到一則；看不到的（私密連結）不通知；改的人自己不通知。
 */
import { iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { notified } from "../../kernel/notify.ts";
import type { Course } from "../catalog/types.ts";
import type { Loaded } from "./load.ts";

type News = { id: string; by: string; /** 剛上架。 */ born: boolean; added: number; /** 日期、地點改了。 */ moved: boolean };
const WAIT = 600;
const QUIET = 6 * 3_600_000;

export async function tellLater(b: Base & { me: { id: string } }, id: string, before: Loaded | null, added: number): Promise<void> {
  const cat = await b.catalog();
  const c = cat.courses.get(id);
  if (!c || c.status !== "published" || c.scope === "link_login" || c.scope === "link_guest") return;
  const was = before?.doc.course;
  const born = !was || was.status !== "published";
  const moved = !!was && !born && c.kind === "course" && [was.starts !== c.starts, was.ends !== c.ends, was.location !== c.location].some(Boolean);
  if (!born && !added && !moved) return;
  // 還在等的那一則併進來，不要把「有新教材」蓋成「日期改了」。
  const had = await row<{ payload_json: string }>(b.db, "SELECT payload_json FROM jobs WHERE key = ? AND status = 'wait'", `tell:${id}`);
  const old = had ? (JSON.parse(had.payload_json) as News) : null;
  const news: News = { id, by: b.me.id, born: born || !!old?.born, added: added + (old?.added ?? 0), moved: moved || !!old?.moved };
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
  if (wait > 0 && !news.born && !news.moved) return { again: Math.ceil(wait / 1000), note: "六小時內通知過了，晚一點再發" };

  const [follow, enrolled] = await Promise.all([
    rows<{ member_id: string; kind: string }>(j.db, "SELECT member_id, kind FROM follows WHERE (kind = 'course' AND target_id = ?1) OR (kind = 'series' AND target_id = ?2) OR (kind = 'center' AND target_id IN (SELECT value FROM json_each(?3)))", c.id, c.series?.id ?? "", JSON.stringify(c.hosts.map((h) => h.unit ?? ""))),
    c.kind === "course" ? rows<{ member_id: string }>(j.db, "SELECT member_id FROM enrollments WHERE course_id = ? AND state = 'ok'", c.id) : [],
  ]);
  const seen = new Set([news.by]);
  const pick = (list: string[]) => list.filter((m) => !seen.has(m) && seen.add(m));
  const by = (kind: string) => follow.filter((f) => f.kind === kind).map((f) => f.member_id);
  const what = clean(c.title);
  const list = [];
  if (news.born) {
    const center = c.hosts.find((h) => h.unit)?.name;
    const kind = c.kind === "list" ? "教材" : "課程";
    list.push(notified(j, { type: "course_new", to: pick(by("center")), title: `${center ?? "你訂閱的中心"}有新${kind}`, body: what, link: c.path, group: `course-new:${c.id}`, once: true }));
    list.push(notified(j, { type: "course_new", to: pick([...by("series"), ...by("course")]), title: `「${c.series?.title ?? what}」有新${kind}`, body: what, link: c.path, group: `course-new:${c.id}`, once: true }));
  } else {
    const mine = enrolled.map((r) => r.member_id);
    if (news.moved) list.push(notified(j, { type: "course_update", to: pick(mine), title: `「${what}」的時間或地點改了`, body: whenWhere(c), link: c.path, group: `course:${c.id}` }));
    if (news.added) list.push(notified(j, { type: "course_update", to: pick([...mine, ...by("course"), ...by("series")]), title: `「${what}」有新教材`, body: `新增了 ${news.added} 筆`, link: c.path, group: `course:${c.id}`, hours: 6 }));
  }
  const did = (await write(j.db, list.flatMap((x) => x.list))).reduce((x, y) => x + y, 0);
  for (const x of list) await x.wake();
  await run(j.db, "UPDATE courses SET told_at = ? WHERE id = ?", iso(Date.now()), c.id);
  return { note: `通知 ${did} 位` };
}
const whenWhere = (c: Course): string => [c.starts ? (c.ends ? `${c.starts} 到 ${c.ends}` : c.starts) : "", c.online ? "線上" : c.location].filter(Boolean).join("・");
export const forget = (b: Base, id: string) => st(b.db, "DELETE FROM jobs WHERE key = ? AND status = 'wait'", `tell:${id}`);

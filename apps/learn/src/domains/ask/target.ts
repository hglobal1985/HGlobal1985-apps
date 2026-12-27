/**
 * 問的是誰、哪一支、哪一堂；AI 可以讀哪幾筆。只讀「提問的人自己看得到、而且整段都有逐字稿」的。
 * 問人的時候，私密連結的課不算：不可以因為有人知道連結，就在別的地方被引用出來。
 */
import { type AiUse, type AskFace, type AskKind, isListed, isSuper, type StarAsk } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Attach, Catalog, Course, CourseGate, Lesson, Person } from "../catalog/index.ts";
import { secondsOf } from "../catalog/index.ts";
import { allOf, nameFor, rosterId } from "../people/who.ts";
import { extFor, readsAs } from "../previews/kinds.ts";
import type { Have } from "../speech/src.ts";
import { isWhole, readySet } from "../speech/store.ts";

export type Target = {
  kind: AskKind;
  /** 存的時候記哪一個、找的時候找哪幾個（同一個人有好幾種寫法、合併過的舊編號）。 */
  id: string;
  ids: readonly string[];
  name: string;
  use: AiUse;
  face: AskFace | null;
  lessons: readonly Lesson[];
  /** 有逐字稿，但他還不能看的有幾筆。 */
  more: number;
  /** 本人、超級管理員：可以關掉讓人問。 */
  own: boolean;
  off: boolean;
  /** 出處指的那一筆教材；他看不到的是 null。 */
  find(id: string): Lesson | null;
};

/** 一次最多讀幾分鐘的影片：幾百筆的大清單只拿前面這麼多，再挑相關的給 AI。 */
const MINUTES = 1500;
/** 同一支影片放在好幾門課裡只讀一次。 */
function onePerPlay(list: readonly Lesson[]): Lesson[] {
  const seen = new Set<string>();
  return list.filter((l) => !seen.has(l.play) && seen.add(l.play));
}
/** 一個人上台分享過、整段都有逐字稿的：open＝他看得到的、more＝還看不到的。人物清單的「AI」標示也用這一份。 */
export function saidAloud(g: CourseGate, ready: Map<string, Have>, who: readonly Person[]): { open: Lesson[]; more: number } {
  const whole = [...new Set(who.flatMap((p) => p.lessons))].filter((l) => isListed(l.course) && isWhole(ready, l));
  const open = onePerPlay(whole.filter((l) => g.lesson(l).open));
  const plays = new Set(open.map((l) => l.play));
  return { open, more: onePerPlay(whole.filter((l) => !plays.has(l.play) && g.fits(l.course) && g.lesson(l).see)).length };
}
/** 找課的寰宇明星「問 AI」那顆按鈕：現在能不能問、為什麼；本人關掉的，別人看不到。 */
export async function askStar(c: Ctx, g: CourseGate, who: readonly Person[]): Promise<StarAsk | null> {
  const me = c.viewer;
  const id = who[0]!.id;
  if (who.some((x) => x.askOff)) return me && (isSuper(me) || who.some((x) => x.member === me.id)) ? { id, why: "現在關著，到個人頁可以打開" } : null;
  const { open, more } = saidAloud(g, await readySet(c), who);
  return { id, why: open.length ? "" : more ? `有 ${more} 場分享你還不能看，可以看以後就能問` : "還沒有逐字稿，所以還不能問" };
}
/** 可以讀字的附件（簡報、PDF、Word…）。 */
export const papers = (l: Lesson): Attach[] => l.files.filter((f) => f.kind === "file" && !!f.key && !!readsAs(extFor(f.name, f.contentType)));
/** 重點卡跟著影片走，同一段影片放在好幾門課共用一張：每一筆都有附的文件才能讀，別門課自己的講義不可以從這裡露出來。 */
export const papersOfAll = (cat: Catalog, l: Lesson): Attach[] => papers(l).filter((f) => (cat.plays.get(l.play) ?? []).every((x) => x.files.some((y) => y.key === f.key)));
/** 只有文件、沒有影片逐字稿的：字真的讀好了才算可以問。 */
async function hasPages(b: Base, files: readonly Attach[]): Promise<boolean> {
  const keys = files.map((f) => f.key);
  return keys.length > 0 && !!(await row(b.db, "SELECT 1 FROM blobs b JOIN preview_pages p ON p.hash = b.hash WHERE b.key IN (SELECT value FROM json_each(?)) LIMIT 1", JSON.stringify(keys)));
}
export const canRead = async (b: Base, ready: Map<string, Have>, l: Lesson, files = papers(l)): Promise<boolean> => isWhole(ready, l) || (await hasPages(b, files));

async function person(c: Ctx, id: string): Promise<Target> {
  const [cat, g, ready] = await Promise.all([c.catalog(), c.gate(), readySet(c)]);
  const who = allOf(cat, id);
  const p = who[0] ?? notFound("這一位");
  const card = await c.roster.card(rosterId(p));
  const { open, more } = saidAloud(g, ready, who);
  const day = (l: Lesson): string => l.on ?? l.course.starts ?? "";
  const mine = new Set(who.map((x) => x.id));
  const me = c.viewer;
  return {
    kind: "person", id: p.id, ids: [...mine, ...[...cat.slugs].filter(([, s]) => s.kind === "person" && mine.has(s.id)).map(([slug]) => slug)],
    name: nameFor(card, p), use: "askPerson", face: { id: card?.id ?? p.id, name: nameFor(card, p), avatar: card?.avatar ?? null },
    lessons: open.sort((a, b) => day(b).localeCompare(day(a))), more,
    own: !!me && (isSuper(me) || who.some((x) => x.member === me.id)), off: who.some((x) => x.askOff),
    find: (x) => {
      const l = cat.lessons.get(x);
      return l && isListed(l.course) && g.lesson(l).open ? l : null;
    },
  };
}
async function lesson(c: Ctx, id: string): Promise<Target> {
  const [cat, g, ready] = await Promise.all([c.catalog(), c.gate(), readySet(c)]);
  const l = cat.lessons.get(id) ?? notFound("這一筆教材");
  const at = g.lesson(l, true);
  if (!at.open) return fail(403, "locked", at.text || "可以看這一筆的人才能問");
  // 同一段影片放在別門課裡的那一筆問過的，在這裡也看得到：出處一律指到現在這一筆。那一筆另外附的文件這裡沒有的話不行：回答可能用到裡面的字。
  const had = new Set(papers(l).map((f) => f.key));
  return { kind: "lesson", id: l.play, ids: [l.play], name: l.title, use: "askCourse", face: null, lessons: (await canRead(c, ready, l)) ? [l] : [], more: 0, own: false, off: false, find: (x) => (papers(cat.lessons.get(x) ?? l).every((f) => had.has(f.key)) ? l : null) };
}
async function course(c: Ctx, id: string): Promise<Target> {
  const [cat, g, ready] = await Promise.all([c.catalog(), c.gate(), readySet(c)]);
  const x: Course = cat.courses.get(id) ?? notFound("這門課");
  if (g.course(x, true).why === "draft") return notFound("這門課"); // 還沒上架、已經封存的，連有幾支都不說
  const whole = onePerPlay([...x.items, ...x.full].filter((l) => isWhole(ready, l)));
  const open = whole.filter((l) => g.lesson(l, true).open);
  let room = MINUTES * 60;
  return {
    kind: "course", id: x.id, ids: [x.id], name: x.title, use: "askCourse", face: null, lessons: open.filter((l) => (room -= secondsOf(l)) >= 0), more: whole.length - open.length, own: false, off: false,
    find: (y) => {
      const l = cat.lessons.get(y);
      return l && g.lesson(l, true).open ? l : null;
    },
  };
}
const BY = { person, lesson, course };
export function targetOf(c: Ctx, kind = c.params["kind"]!, id = c.params["id"]!): Promise<Target> {
  return Object.hasOwn(BY, kind) ? BY[kind as AskKind](c, id) : notFound("這一頁");
}

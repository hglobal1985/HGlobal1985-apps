/**
 * 問的是誰、哪一支、哪一堂；AI 可以讀哪幾筆，都要整段有逐字稿。
 * 後台「問 AI › 回答方式」決定（杜杜龍 2026-12-28）：包含＝他全部上架的課都讀，大家拿到同一份答案；排除＝只讀提問的人自己看得到的。
 * 草稿、封存、後台「不給 AI 讀」的，兩種都不讀。問人的時候，私密連結的課不算：不可以因為有人知道連結，就在別的地方被引用出來。
 * 「問」照他的權限和次數；「看大家問過的」只有上台者本人和超級管理員（杜杜龍 2026-12-28），其他人只看得到自己問的。
 */
import { type AiUse, type AskFace, type AskKind, type Card, SOON, isListed, isSuper, type StarAsk } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import type { Attach, Catalog, Course, CourseGate, Lesson, Person } from "../catalog/index.ts";
import { secondsOf } from "../catalog/index.ts";
import { allOf, nameFor, rosterId, saysOf } from "../people/who.ts";
import { extFor, readsAs } from "../previews/kinds.ts";
import type { Have } from "../speech/src.ts";
import { isWhole, readySet } from "../speech/store.ts";

export type Target = {
  kind: AskKind;
  /** 存的時候記哪一個、找的時候找哪幾個（同一個人有好幾種寫法、合併過的舊編號）。 */
  id: string;
  ids: readonly string[];
  /** 問人的時候：他在教材上的每一個編號。 */
  who: readonly string[];
  name: string;
  use: AiUse;
  face: AskFace | null;
  lessons: readonly Lesson[];
  /** 不看權限的話，總共讀哪幾筆：和 lessons 一樣＝大家共用的那一份答案。 */
  all: readonly Lesson[];
  /** 有逐字稿，但他還不能看的有幾筆。 */
  more: number;
  /** 本人、超級管理員：可以關掉讓人問。 */
  own: boolean;
  /** 看得到大家問過的：上台者本人（問影片、問整堂課是在裡面上台的人）和超級管理員。其他人只看得到自己問的。 */
  sees: boolean;
  off: boolean;
  /** 可以看問答，但他還不能問的原因（這一筆他打不開、這一位的獎銜不到）；空白＝沒有這個問題。 */
  lock: string;
  /** 因為獎銜不到所以不能問的原因；有寫的話 lock 是同一句。 */
  barred?: string;
  /** 出處指的那一筆教材；草稿、封存、私密連結的（他又打不開）是 null。gate＝他還不能播的原因。 */
  cite(id: string): Cite | null;
};
export type Cite = { l: Lesson; gate: string };
/** 問答的出處指到哪裡：上架的每個人都看得到是哪一筆，能不能播照那一筆的規則。 */
function citeOf(g: CourseGate, l: Lesson | undefined, direct: boolean): Cite | null {
  if (!l) return null;
  const at = g.lesson(l, direct);
  if (at.open && (direct || isListed(l.course))) return { l, gate: "" };
  return isListed(l.course) && at.see ? { l, gate: at.text || "你還不能看這一筆" } : null;
}

/** 一次最多讀幾分鐘的影片：幾百筆的大清單只拿前面這麼多，再挑相關的給 AI。 */
export const MINUTES = 1500;
/** 同一支影片放在好幾門課裡只讀一次。 */
export function onePerPlay(list: readonly Lesson[]): Lesson[] {
  const seen = new Set<string>();
  return list.filter((l) => !seen.has(l.play) && seen.add(l.play));
}
/** 後台決定的讀法：全部都讀、還是只讀他看得到的；哪幾段影片不給 AI 讀（那一門課裡的，放在別門課也不讀）；low＝上台者獎銜都不到、不收的教材。 */
export type How = { all: boolean; /** 他只是主持的教材，問他的時候也讀。 */ host: boolean; skip: ReadonlySet<string>; low: ReadonlySet<string> };
export async function howOf(b: Base): Promise<How> {
  const [{ all, skip, host }, cat, bar] = await Promise.all([b.settings("ask"), b.catalog(), rankBar(b)]);
  return { all, host, skip: new Set(skip.flatMap((id) => (cat.courses.has(id) ? itemsOf(cat.courses.get(id)!).map((l) => l.play) : []))), low: await lowLessons(b, cat, bar) };
}
/** 這一筆教材的上台者；沒寫上台者的看主持人。 */
const onStage = (l: Lesson): Lesson["people"] => {
  const speakers = l.people.filter((x) => x.role === "speaker");
  return speakers.length ? speakers : l.people;
};
/** 超級管理員、或在這幾筆裡上台的人本人。 */
const seesOf = (me: Ctx["viewer"], list: readonly Lesson[]): boolean => !!me && (isSuper(me) || list.some((l) => onStage(l).some((x) => x.person.member === me.id)));
/** 有寫上台者（只寫主持人的看主持人）、但沒有一位獎銜夠的教材。沒寫是誰的照收；名片暫時讀不到時不知道獎銜，也照收。 */
async function lowLessons(b: Base, cat: Catalog, bar: RankBar): Promise<Set<string>> {
  const cards = await b.roster.cards([...cat.people.values()].map(rosterId)).catch(() => null);
  if (!cards) return new Set();
  const fits = new Map<Person, boolean>();
  const fit = (p: Person): boolean => fits.get(p) ?? fits.set(p, !bar(cards.get(rosterId(p)), allOf(cat, p.id))).get(p)!;
  return new Set([...cat.lessons.values()].filter((l) => {
    const on = onStage(l);
    return on.length > 0 && !on.some((x) => fit(x.person));
  }).map((l) => l.id));
}
const itemsOf = (x: Course): Lesson[] => [...x.items, ...x.full];
/** 這幾位在這一筆裡是分享的人，不是只有主持。 */
const spokeIn = (who: readonly Person[], l: Lesson): boolean => l.people.some((x) => x.role !== "host" && who.includes(x.person));
/** 一個人上台分享過、可以給 AI 讀的全部（不看是誰在問）。勾了「主持」的那幾筆不算他講的，不列入（杜杜龍 2026-12-31；後台「問 AI › 安全把關」可以改）。 */
export const allSaid = (ready: Map<string, Have>, who: readonly Person[], how: How): Lesson[] =>
  [...new Set(who.flatMap((p) => p.lessons))].filter((l) => isListed(l.course) && isWhole(ready, l) && !how.skip.has(l.play) && !how.low.has(l.id) && (how.host || spokeIn(who, l)));
/** 整堂課可以給 AI 讀的全部。 */
export const allIn = (ready: Map<string, Have>, x: Course, how: How): Lesson[] => onePerPlay(itemsOf(x).filter((l) => isWhole(ready, l) && !how.skip.has(l.play) && !how.low.has(l.id)));
/** 太長的只拿前面這麼多分鐘。 */
export function inRoom(list: readonly Lesson[]): Lesson[] {
  let room = MINUTES * 60;
  return list.filter((l) => (room -= secondsOf(l)) >= 0);
}
/** open＝這個人問的時候讀哪幾筆、more＝他還看不到的。人物清單的「AI」標示也用這一份。 */
export function saidAloud(g: CourseGate, ready: Map<string, Have>, who: readonly Person[], how: How): { open: Lesson[]; more: number } {
  const whole = allSaid(ready, who, how);
  if (how.all) return { open: onePerPlay(whole), more: 0 };
  const open = onePerPlay(whole.filter((l) => g.lesson(l).open));
  const plays = new Set(open.map((l) => l.play));
  return { open, more: onePerPlay(whole.filter((l) => !plays.has(l.play) && g.lesson(l).see)).length };
}
/**
 * 問 AI 只收獎銜夠的上台者（杜杜龍 2026-12-28：21% 以上，全站同一個門檻；哪一級在後台「問 AI › 安全把關」）。沒有獎銜的也不收。
 * 回傳的函式給「不收的原因」，空白＝可以問。獎銜和名單上寫的同一套算法。問人、問影片、問整堂課、建議問題都只看這一份。
 */
export type RankBar = (card: Card | null | undefined, who: readonly Person[]) => string;
/** 因為獎銜不到而不能問時寫的那一句。 */
const lowSay = (name: string): string => `獎銜 ${name} 以上的分享者才開放問 AI`;
export async function lowWhy(b: Base): Promise<string> {
  const [{ minRank }, ranks] = await Promise.all([b.settings("ask"), ranksOf(b).catch(() => [])]);
  return lowSay(ranks.find((r) => r.code === minRank)?.name ?? "");
}
export async function rankBar(b: Base): Promise<RankBar> {
  const [{ minRank }, ranks] = await Promise.all([b.settings("ask"), ranksOf(b).catch(() => [])]);
  const need = ranks.find((r) => r.code === minRank);
  return (card, who) => (!need || who.some((p) => saysOf(card, p, ranks).rankLevel >= need.level) ? "" : lowSay(need.name));
}
/** 找課的寰宇明星「問 AI」那顆按鈕：有逐字稿的都打得開（打開是聊天視窗），能不能問進去才寫；本人關掉的，別人看不到。 */
export async function askStar(c: Ctx, g: CourseGate, who: readonly Person[], card: Card | undefined): Promise<StarAsk | null> {
  const me = c.viewer;
  const id = who[0]!.id;
  if (who.some((x) => x.askOff)) return me && (isSuper(me) || who.some((x) => x.member === me.id)) ? { id, why: "現在關著，到個人頁可以打開" } : null;
  const low = (await rankBar(c))(card, who);
  if (low) return { id, why: low };
  const { open, more } = saidAloud(g, await readySet(c), who, await howOf(c));
  return { id, why: open.length || more ? "" : SOON };
}
/** 可以讀字的附件（簡報、PDF、Word…）。 */
/** 另外設了預覽資格的檔案，AI 不讀：答案大家都看得到，不可以把裡面的內容講出去。 */
const openToSee = (l: Lesson, f: Attach): boolean => ["", "guest"].includes(f.look || l.course.look);
export const papers = (l: Lesson): Attach[] => l.files.filter((f) => f.kind === "file" && !!f.key && openToSee(l, f) && !!readsAs(extFor(f.name, f.contentType)));
/** 重點卡跟著影片走，同一段影片放在好幾門課共用一張：每一筆都有附的文件才能讀，別門課自己的講義不可以從這裡露出來。 */
export const papersOfAll = (cat: Catalog, l: Lesson): Attach[] => papers(l).filter((f) => (cat.plays.get(l.play) ?? []).every((x) => x.files.some((y) => y.key === f.key)));
/** 只有文件、沒有影片逐字稿的：字真的讀好了才算可以問。 */
async function hasPages(b: Base, files: readonly Attach[]): Promise<boolean> {
  const keys = files.map((f) => f.key);
  return keys.length > 0 && !!(await row(b.db, "SELECT 1 FROM blobs b JOIN preview_pages p ON p.hash = b.hash WHERE b.key IN (SELECT value FROM json_each(?)) LIMIT 1", JSON.stringify(keys)));
}
export const canRead = async (b: Base, ready: Map<string, Have>, l: Lesson, files = papers(l)): Promise<boolean> => isWhole(ready, l) || (await hasPages(b, files));

async function person(c: Ctx, id: string): Promise<Target> {
  const [cat, g, ready, how] = await Promise.all([c.catalog(), c.gate(), readySet(c), howOf(c)]);
  const who = allOf(cat, id);
  const p = who[0] ?? notFound("這一位");
  const card = await c.roster.card(rosterId(p));
  const low = (await rankBar(c))(card, who);
  const { open, more } = saidAloud(g, ready, who, how);
  const day = (l: Lesson): string => l.on ?? l.course.starts ?? "";
  const mine = new Set(who.map((x) => x.id));
  const me = c.viewer;
  const own = !!me && (isSuper(me) || who.some((x) => x.member === me.id));
  return {
    kind: "person", id: p.id, who: [...mine], ids: [...mine, ...[...cat.slugs].filter(([, s]) => s.kind === "person" && mine.has(s.id)).map(([slug]) => slug)],
    name: nameFor(card, p), use: "askPerson", face: { id: card?.id ?? p.id, name: nameFor(card, p), avatar: card?.avatar ?? null },
    lessons: open.sort((a, b) => day(b).localeCompare(day(a))), all: onePerPlay(allSaid(ready, who, how)), more,
    own, sees: own, off: who.some((x) => x.askOff), lock: low, ...(low ? { barred: low } : {}),
    cite: (x) => citeOf(g, cat.lessons.get(x), false),
  };
}
async function lesson(c: Ctx, id: string): Promise<Target> {
  const [cat, g, ready, how] = await Promise.all([c.catalog(), c.gate(), readySet(c), howOf(c)]);
  const l = cat.lessons.get(id) ?? notFound("這一筆教材");
  const at = g.lesson(l, true);
  const lock = at.open ? "" : at.text || "可以看這一筆的人才能問";
  // 上架的打得開（裡面是自己問過的，能不能問另外寫原因）；草稿、封存、私密連結的照舊。
  if (lock && !(isListed(l.course) && at.see)) return fail(403, "locked", lock);
  // 同一段影片放在別門課裡的那一筆問過的，在這裡也看得到：出處一律指到現在這一筆。那一筆另外附的文件這裡沒有的話不行：回答可能用到裡面的字。
  const had = new Set(papers(l).map((f) => f.key));
  const low = how.low.has(l.id) ? await lowWhy(c) : "";
  const reads = !low && !how.skip.has(l.play) && (await canRead(c, ready, l)) ? [l] : [];
  return {
    kind: "lesson", id: l.play, ids: [l.play], who: [], name: l.title, use: "askCourse", face: null, lessons: lock ? [] : reads, all: reads, more: 0, own: false, sees: seesOf(c.viewer, [l]), off: false, lock: low || lock, ...(low ? { barred: low } : {}),
    cite: (x) => (papers(cat.lessons.get(x) ?? l).every((f) => had.has(f.key)) ? { l, gate: lock } : citeOf(g, cat.lessons.get(x), false)),
  };
}
async function course(c: Ctx, id: string): Promise<Target> {
  const [cat, g, ready, how] = await Promise.all([c.catalog(), c.gate(), readySet(c), howOf(c)]);
  const x: Course = cat.courses.get(id) ?? notFound("這門課");
  if (g.course(x, true).why === "draft") return notFound("這門課"); // 還沒上架、已經封存的，連有幾支都不說
  const whole = allIn(ready, x, how);
  const mine = whole.filter((l) => g.lesson(l, true).open);
  // 整堂都還打不開的人不能問；打得開一部分的，照後台的設定決定要不要連其他幾支一起讀。
  const open = how.all && mine.length ? whole : mine;
  // 有可以讀的內容，但全部是獎銜不到的人講的。
  const low = !whole.length && itemsOf(x).some((l) => how.low.has(l.id) && isWhole(ready, l)) ? await lowWhy(c) : "";
  return {
    kind: "course", id: x.id, ids: [x.id], who: [], name: x.title, use: "askCourse", face: null, lessons: inRoom(open), all: inRoom(whole), more: whole.length - open.length, own: false, sees: seesOf(c.viewer, itemsOf(x)), off: false, lock: low, ...(low ? { barred: low } : {}),
    cite: (y) => citeOf(g, cat.lessons.get(y), true),
  };
}
const BY = { person, lesson, course };
export function targetOf(c: Ctx, kind = c.params["kind"]!, id = c.params["id"]!): Promise<Target> {
  return Object.hasOwn(BY, kind) ? BY[kind as AskKind](c, id) : notFound("這一頁");
}

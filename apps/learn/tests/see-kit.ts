/** 「誰看得到」護欄的小工具：打哪幾個網址、每一種身分可以看到多少、回應裡有沒有不該出現的字。 */
import { HOLDER, KINDS, type Kind, NEVER, PRIVATE } from "./see-world.ts";

export type Shot = {
  url: string;
  /** url 已經是整個路徑（沒有的話前面要接上網址本身）。 */
  all?: true;
  /** 直接指到這一種內容（別人給了他連結）。 */
  k?: Kind;
  /** 大家都看得到的清單用連結區塊連到每一種：和直接打開一樣；草稿、封存的什麼都沒有。 */
  mix?: true;
  /** 他自己看過、存過的：用連結看過的私密連結課，照樣列給他自己。 */
  mine?: true;
  /** 用人物的網址打開、編輯挑上台的人：名字和照片本來就是公開的。 */
  person?: true;
  /** 短影音只看身分：鎖獎銜、要報名的也播一段。 */
  reel?: true;
  /** 報名的原因：審核的人要看得到。 */
  asked?: true;
  /** 問 AI 的紀錄：上架的課，問題、回答（會引用講過的話）、出處的那一句，每個人都看得到（杜杜龍 2026-12-27）；草稿、封存、私密連結的不行。 */
  open?: true;
  /** 後台「AI 讀哪些課」選「包含在回答裡」（杜杜龍 2026-12-28）：上架的課講過的話，AI 都可以拿來回答；附的文件、草稿、封存、私密連結的不行。 */
  said?: true;
};
export const plain = (...list: string[]): Shot[] => list.map((url) => ({ url }));
/** 整個路徑（網址裡有編號的）。 */
export const whole = (...list: string[]): Shot[] => list.map((url) => ({ url, all: true }));
/** 每一種看不到的內容各打一次。 */
export const each = (f: (k: Kind, i: number) => string[], all = false): Shot[] => KINDS.flatMap((k, i) => f(k, i).map((url): Shot => ({ url, k, ...(all ? { all: true as const } : {}) })));
export const mark = (more: Omit<Shot, "url">, list: Shot[]): Shot[] => list.map((s) => ({ ...s, ...more }));

/** 0 完全不可以出現、1 看得到標題和封面（內容鎖著）、2 全部。 */
type Level = 0 | 1 | 2;
type See = Record<Kind, Level>;
// 上架的課每個人都看得到標題和封面（杜杜龍 2026-12-27）；草稿、封存、私密連結的不行。
const NONE: See = { draft: 0, gone: 0, team: 1, hid: 1, link: 0, rank: 1, pay: 1 };
const TEAM: See = { ...NONE, team: 2 };
const ALL: See = { draft: 2, gone: 2, team: 2, hid: 2, link: 2, rank: 2, pay: 2 };
/**
 * 每一種身分在清單、搜尋、推薦裡看得到哪些。權限大的先打：他的結果要是進了大家共用的快取，後面的人就會看到。
 * holder＝主辦那個中心的夥伴、newbie＝別的中心、editor＝別的中心的小編（不能編這幾門）。
 */
export const WHO: Record<string, See> = {
  super: ALL, secretary: ALL, founder: ALL, president: { ...TEAM, rank: 1 }, reviewer: TEAM, sound: TEAM, editor: TEAM, holder: TEAM, partner: TEAM, newbie: TEAM, consumer: NONE, outsider: NONE, guest: NONE,
};
/** 沒有開放給他這種身分的：短影音不出現，留言也看不到。 */
const notHis = (list: See, k: Kind): boolean => list !== ALL && (k === "hid" || (k === "team" && list.team < 2));
const min1 = (n: Level): Level => (n > 1 ? n : 1);
/** 這一次最多可以看到哪些。 */
function mayOf(who: string, s: Shot): See {
  const list = WHO[who]!;
  if (list === ALL) return list;
  // 拿到連結點進來：上架的看得到標題和封面；私密連結的課，登入的人打得開。
  const link: See = { ...list, team: min1(list.team), hid: 1, link: who === "guest" ? 1 : 2 };
  if (s.mix) return link;
  if (s.k) return { ...list, [s.k]: link[s.k] };
  return s.mine ? { ...list, link: link.link } : list;
}
/** 不該出現卻出現的字；空的＝沒有漏。 */
export function leaks(who: string, s: Shot, body: string): string[] {
  // 他自己打的字會原樣回來，不算。
  const text = body.replace(/"q":"(?:[^"\\]|\\.)*"/g, "");
  const [may, list] = [mayOf(who, s), WHO[who]!];
  const bad: string[] = [];
  for (const k of KINDS) {
    const find = (p: string): void => void bad.push(...[...text.matchAll(new RegExp(p, "g"))].map((m) => m[0]).filter((x) => !(s.person && /^(記號外人|outer-face)/.test(x))));
    if (may[k] < 1) find(`記號外[^\\s"，。・、：]{0,6}?${k}|outer-[a-z]+-${k}|zz${k}Se`);
    if (may[k] < 2) find(s.said && may[k] > 0 && k !== "link" ? `記號內(?!問題|回答|出處|字幕|後面)[^\\s"，。・、：]{0,6}?${k}` : s.open && may[k] > 0 && k !== "link" ? `記號內(?!問題|回答|出處|字幕|後面|文件)[^\\s"，。・、：]{0,6}?${k}` : `記號內[^\\s"，。・、：]{0,6}?${k}`);
    if (may[k] < (s.reel && (s.k === k || !notHis(list, k)) ? 1 : 2)) find(`innerSecret${k}0`);
    // 教材的留言：打得開的，和會出現在他短影音裡的，都看得到。
    if (may[k] < 2 && (list[k] < 1 || notHis(list, k))) find(`記號中留言${k}`);
  }
  const hq = who === "super" || who === "secretary";
  if (who !== HOLDER) for (const [name, v] of Object.entries(PRIVATE)) if (text.includes(v) && !(s.asked && hq && name === "draft")) bad.push(`私人的（${name}）`);
  for (const [name, v] of Object.entries(NEVER)) if (text.includes(v)) bad.push(`誰都不可以看到的（${name}）`);
  return [...new Set(bad)];
}

/** 後台每一頁給哪些身分：手抄一份，改了 packages/shared/src/pages 這裡也要跟著改。沒寫的只有超級管理員。 */
const HQ = ["super", "secretary"];
const REVIEW = [...HQ, "reviewer", "president"];
const STAFF = [...REVIEW, "sound"];
const PAGES: Record<string, readonly string[]> = {
  today: STAFF, library: STAFF, people: STAFF, reviews: REVIEW, why: REVIEW, editors: [...HQ, "president", "sound"],
  ...Object.fromEntries("quotes stats book couples roles fields units ranks changes files schedule-remind schedules centers parking review-rules reg-stats list-backdrops tasks badges".split(" ").map((x) => [x, HQ])),
};
/** 這一支網址，這種身分可不可以用（不可以的一定要回 401、403）。 */
export function mayUse(who: string, need: string): boolean {
  if (need === "open" || need === "guest") return true;
  if (who === "guest" || need === "internal") return false;
  if (need === "member" || need === "ready") return true;
  if (need === "editor") return [...STAFF, "editor"].includes(who);
  return need === "super" ? who === "super" : (PAGES[need.slice(5)] ?? ["super"]).includes(who);
}

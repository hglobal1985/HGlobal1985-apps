/**
 * 問 AI：問一位上台的人、問這一支影片、問整堂課，三種是同一套；還有每一筆教材的重點卡和三題小測驗。
 * 都只用裡面真的講過的話：回答和重點附上是第幾秒說的，伺服器核對過才會出現，點了從那一句開始播。
 */
import type { AiLeft } from "./ai.ts";

/** 問題最多幾個字。 */
export const ASK_MAX = 300;
/** 接著問的時候，AI 記得前面幾題。 */
export const ASK_BACK = 3;
/** AI 還沒有內容可以回答時寫的字（杜杜龍 2026-12-27：不寫「逐字稿」，會員看不懂）。 */
export const SOON = "即將開放，敬請期待";
export type AskKind = "person" | "lesson" | "course";

/** 根據的是哪一段：影片給秒數（影片原始的），文件給第幾頁。 */
export type AskSpot = { lesson: string; title: string; /** 那一筆教材的網址。 */ path: string; course: string; /** 影片裡的時間（播放器上看到的）。 */ sec: number | null; start: number; doc: { file: string; page: number } | null };
export type AskCite = AskSpot & { /** 那一堂屬於哪個系列（整頁清單分組用）。 */ series: string; text: string; /** 他還不能播這一筆的原因；null＝可以播。 */ gate: string | null };
export type AskFace = { id: string | null; name: string; avatar: string | null };
export type AskRow = {
  id: string;
  question: string;
  at: string;
  who: AskFace;
  mine: boolean;
  /** 可以刪掉：自己問的、本人、超級管理員。 */
  drop: boolean;
  /** 接著哪一題問的。 */
  follows: string | null;
  state: "work" | "done" | "failed";
  why: string;
  answer: string;
  cites: AskCite[];
  /** 也可以接著問。 */
  more: string;
  /** 回答下面的小字：這一題扣了沒有、為什麼、還剩幾次。只有自己問的有。 */
  note?: string;
  /** 固定回覆（敏感話題）：不是 AI 回的。 */
  fixed?: boolean;
  /** 存在問答庫裡的那一份：可以說有沒有幫助、本人可以補充。 */
  bank?: { id: string; /** 我說有幫助（true）、沒有（false）、還沒說（null）。 */ vote: boolean | null; /** 本人補充的話。 */ add: string } | null;
  /** 我收藏了。 */
  kept?: boolean;
};
/** GET /ask/person/:id、/ask/lesson/:id、/ask/course/:id */
export type AskBoard = {
  /** 因為上台者獎銜不到、不開放問的原因；沒寫＝沒有這個問題。 */
  barred?: string;
  /** 現在能不能問；不能的話 why 是原因。 */
  open: boolean;
  why: string;
  /** 本人。問影片、問課程是 null。 */
  face: AskFace | null;
  /** AI 會讀哪幾筆：提問的人看得到、而且整段都有逐字稿的。 */
  reads: number;
  /** 有逐字稿，但這個人還不能看的有幾筆。 */
  more: number;
  left: AiLeft;
  /** 還可以問，但只拿得到問過的答案（次數用完、AI 在休息）：原因。 */
  soft?: string;
  /** 建議的問題裡，已經有存好的答案、不扣次數的那幾題。 */
  free?: string[];
  /** 後台打開的附加功能。 */
  tools?: AskTools;
  /** 後台寫的公告，置頂在聊天室最上面；空白＝沒有。 */
  notice?: string;
  /** 建議問題，最多 5 題：他還沒問過的，問過的由後面的補上；空的＝都問過了，或 AI 還沒有內容可以回答。 */
  starts: string[];
  /** 問人的才有：他全部還沒問過的題目，照哪一堂課分好（扭蛋、全部題目）。 */
  bag?: AskBag;
  /** 扭蛋要搖多用力（SHAKE_FORCE 第幾級）、連續幾秒才抽；後台可以改。 */
  shake?: { hard: number; sec: number };
  /** 扭蛋的音樂、音效多大聲（百分比）；後台可以改。 */
  volume?: { song: number; sfx: number };
  /** 畫面上放幾顆扭蛋；後台可以改。 */
  eggs?: number;
  /** 連點扭蛋：per 下送 give 次問 AI、隔 gap 秒以內都算連續、每 boom 下放一次煙火；rest＝今天還可以送幾次（0＝不送，也不用來報到）。 */
  taps?: { per: number; gap: number; boom: number; give: number; rest: number };
  /** 扭蛋連點排行榜有沒有打開。 */
  ranks?: boolean;
  /** 這一頁的本人（或超級管理員）：可以關掉、打開。 */
  own: boolean;
  /** 看得到大家問過的（上台者本人、超級管理員）；沒寫的人 items 只有自己問的。 */
  sees?: boolean;
  off: boolean;
  items: AskRow[];
  next: string | null;
};
/** POST /ask/taps：got＝這一次送了幾次，rest＝今天還可以送幾次。 */
export type TapGift = { run: string; got: number; rest: number };
/** 一位上台者的題目。groups＝哪幾堂課（新的在前面）；list 的 g 是第幾個 group。 */
export type AskBag = { groups: AskGroup[]; list: { q: string; g: number }[] };
export type AskGroup = { /** 哪一段影片；空白＝不分哪一堂。 */ id: string; title: string; /** 屬於哪一門課。 */ sub: string };
/** 不分哪一堂的那一組叫什麼。 */
export const ASK_ANY = "精選問題";
export type AskTools = { addon: boolean; course: boolean; listen: boolean; keep: boolean; vote: boolean };
/** GET /ask/kept：我收藏的 AI 回答。 */
export type KeptAsk = { id: string; kind: AskKind; /** AI 某某、課名。 */ name: string; path: string; question: string; answer: string; at: string };
/** 本人補充最多幾個字。 */
export const ASK_ADD_MAX = 300;

// ───────────── 後台「問 AI」 ─────────────
export type BankFilter = "hot" | "fresh" | "bad" | "none";
/** GET /admin/ask/home */
export type AskHome = {
  /** 現在不能問 AI 的原因（額度用完…）；空白＝可以。 */
  rest: string;
  today: { all: number; free: number; ai: number };
  todo: Record<Exclude<BankFilter, "hot">, number>;
};
/** 問答庫的一題。 */
export type BankItem = {
  id: string; kind: AskKind; /** 問誰、哪一堂。 */ name: string; path: string; question: string; answer: string; add: string;
  hits: number; good: number; bad: number;
  /** 固定：人看過的標準答案，講師有新內容也不會自動換掉。 */
  pinned: boolean;
  /** 講師有新的內容（或拿掉了），這一份還沒更新。 */
  fresh: boolean;
  /** 課裡沒有講到。 */
  none: boolean;
  /** 依權限分開存的那一份。 */
  apart: boolean;
  at: string;
};
export const ANSWER_MAX = 2000;

/** 一題題目最多、最少幾個字（扭蛋的紙條、清單的一列放得下）。 */
export const ASK_Q = [4, 40] as const;
/** GET /admin/ask/qs?q=&least= ：AI 出題的總覽。q＝找題目；least＝先看看改成至少幾題要花多少。 */
export type AskQHome = {
  people: { id: string; name: string; avatar: string | null; talks: number; qs: number; /** 還有幾堂不到最少的題數。 */ lack: number }[];
  /** 還差的那幾堂全部出完，大概要多少美元。 */
  usd: number;
  /** 幾堂還沒出夠、總共差幾題；done＝內容太短，AI 試過了還是不夠。 */
  lack: { talks: number; qs: number; done: number };
  /** 總共幾堂、幾題。 */
  all: { talks: number; qs: number };
  /** 現在不能出題的原因；空白＝可以。 */
  rest: string;
  /** 用字找的時候：每一位的題目裡有這幾個字的。 */
  found?: { id: string; q: string; person: string; name: string }[];
};
/** wait＝排隊等 AI 出；short＝內容太短，AI 試過了還是不夠；gone＝課下架了、或還沒有逐字稿，會員看不到。 */
export type AskTalkAt = AskGroup & { qs: number; state: "ok" | "wait" | "short" | "gone" };
export type AskQ = { id: string; q: string; /** 哪一段影片；空白＝不分哪一堂。 */ play: string; /** AI 出的，沒有人改過。 */ ai: boolean; /** 自己加的。 */ own: boolean; at: string };
/** GET /admin/ask/qs/person/:id */
export type AskQPerson = { id: string; name: string; path: string; talks: AskTalkAt[]; items: AskQ[] };

/** 聊天清單上的一列：我和「AI 某某」問過的（杜杜龍 2026-12-27）。text＝最後一次的回答，還沒好就是問題。 */
/** rank＝他的獎銜（沒有就不帶），名單上寫在名字後面（杜杜龍 2026-12-28）。 */
export type AskTalk = { id: string; face: AskFace; rank?: string; text: string; at: string } & AskRank;
/** 「問 AI」的名單怎麼排會用到的兩件事。first＝寰宇系統創辦人；pin＝我釘選的時間（沒釘就沒有）。 */
export type AskRank = { first?: true; pin?: string };
/** 「問 AI」的名單最多釘選幾位（杜杜龍 2026-12-28），和聊天的釘選分開算。 */
export const AI_PIN_MAX = 5;
/** 同一個 seed 每一位的號碼固定：名單重讀（每分鐘一次）時順序才不會一直跳。 */
function lot(seed: number, id: string): number {
  let h = seed | 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}
/** 名單的順序（杜杜龍 2026-12-28）：我釘選的（新釘的在上）→ 寰宇系統創辦人 → 其他每一位隨機。換一個 seed 就重新洗牌。 */
export function aiOrder<T extends AskRank & { id: string }>(list: readonly T[], seed: number): T[] {
  const rank = (x: T): number => (x.pin ? 0 : x.first ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b) || (b.pin ?? "").localeCompare(a.pin ?? "") || lot(seed, a.id) - lot(seed, b.id));
}
/** 和「AI 某某」聊的那一頁：從哪裡進來都是同一個畫面，只有自己問過的（杜杜龍 2026-12-28）。以前分享出去、帶 ?all=1 的網址照樣打得開。 */
export const askRoom = (id: string): string => `/chat/ai/${encodeURIComponent(id)}`;
/** 問完了：這一題，和今天還剩幾次。 */
export type Asked = { row: AskRow; left: AiLeft };

/** 是不是同一題：不管空格和最後的標點。 */
export const sameAsk = (q: string): string => q.replace(/\s+/g, "").replace(/[?？。!！]*$/, "");
/** 一般的建議：新夥伴最常卡住的幾件事。上台的人有自己的，不夠三題才用這裡的補（伺服器 ask/starts.ts）。 */
export const ASK_STARTS: Record<AskKind, readonly string[]> = {
  person: ["新人第一步該做什麼？", "被拒絕怎麼辦？", "忙的時候怎麼安排時間？"],
  lesson: ["這一支在講什麼？", "我今天可以先做哪一件事？"],
  course: ["這堂課最重要的是什麼？", "剛開始要先看哪一支？"],
};

/** 一個重點：標題、說明、在影片的第幾秒。 */
export type KeyPoint = { title: string; text: string; sec: number | null };
/** 一題小測驗：三個選項、right 是對的那一個。 */
export type QuizItem = { q: string; options: string[]; right: number; why: string; sec: number | null };
export const CARDS = { points: 8, title: 30, text: 160, quiz: 3, options: 3, q: 80, option: 50, why: 120 } as const;
/** GET /cards/:教材 */
export type LessonCards = {
  state: "none" | "work" | "done" | "failed";
  why: string;
  points: KeyPoint[];
  quiz: QuizItem[];
  ver: number;
  /** 誰請 AI 做的、最後誰改過。 */
  made: { by: string; at: string } | null;
  edited: { by: string; at: string } | null;
  /** 影片從第幾秒開始播：畫面上的時間要減掉它。 */
  start: number;
  /** make＝可以請 AI 做（why 是不能的原因）；edit＝可以改、可以重做。 */
  can: { make: boolean; edit: boolean; why: string };
  left: AiLeft;
};
/** 存之前檢查：空白的拿掉、太長的說清楚。回錯誤的說明，沒有問題是 null。 */
export function checkCards(points: readonly KeyPoint[], quiz: readonly QuizItem[]): string | null {
  if (!points.length) return "至少要有一個重點";
  if (points.length > CARDS.points) return `重點最多 ${CARDS.points} 個`;
  for (const [i, p] of points.entries()) {
    if (!p.title.trim()) return `第 ${i + 1} 個重點還沒有標題`;
    if (p.title.length > CARDS.title) return `第 ${i + 1} 個重點的標題最多 ${CARDS.title} 個字`;
    if (p.text.length > CARDS.text) return `第 ${i + 1} 個重點的說明最多 ${CARDS.text} 個字`;
  }
  for (const [i, x] of quiz.entries()) {
    if (!x.q.trim()) return `第 ${i + 1} 題還沒有題目`;
    if (x.options.length !== CARDS.options || x.options.some((o) => !o.trim())) return `第 ${i + 1} 題要有 ${CARDS.options} 個選項`;
    if (new Set(x.options.map((o) => o.trim())).size !== x.options.length) return `第 ${i + 1} 題有兩個選項一樣`;
    if (!Number.isInteger(x.right) || x.right < 0 || x.right >= x.options.length) return `第 ${i + 1} 題還沒有選正確答案`;
  }
  return quiz.length > CARDS.quiz ? `小測驗最多 ${CARDS.quiz} 題` : null;
}

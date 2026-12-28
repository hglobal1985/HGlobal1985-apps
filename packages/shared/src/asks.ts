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
export type AskCite = AskSpot & { text: string; /** 他還不能播這一筆的原因；null＝可以播。 */ gate: string | null };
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
};
/** GET /ask/person/:id、/ask/lesson/:id、/ask/course/:id */
export type AskBoard = {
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
  /** 後台寫的公告，置頂在聊天室最上面；空白＝沒有。 */
  notice?: string;
  /** 建議問題，最多 5 題：他還沒問過的，問過的由後面的補上；空的＝都問過了，或 AI 還沒有內容可以回答。 */
  starts: string[];
  /** 這一頁的本人（或超級管理員）：可以關掉、打開。 */
  own: boolean;
  off: boolean;
  items: AskRow[];
  next: string | null;
};
/** 聊天清單上的一列：我和「AI 某某」問過的（杜杜龍 2026-12-27）。text＝最後一次的回答，還沒好就是問題。 */
export type AskTalk = { id: string; face: AskFace; text: string; at: string };
/** 和「AI 某某」聊的那一頁。平常只有自己問過的；all＝從找課、個人頁按「問 AI」進來的，看得到大家問過的，才不會重複問。 */
export const askRoom = (id: string, all = false): string => `/chat/ai/${encodeURIComponent(id)}${all ? "?all=1" : ""}`;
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

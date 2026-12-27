/**
 * 每一則通知在聊天的哪一位 AI助理那裡看（杜杜龍 2026-12-27：鈴鐺那一頁永久移除）。
 * 哪一種歸哪一位只有 shared 的 helperOf 一個判斷，這裡只把它變成資料庫的查詢條件，和「這幾則要到哪一頁看」。
 */
import { NOTICE_HELPERS, NOTICE_TYPES, type NoticeHelper, helperOf, helperPath, noticeDef } from "../../shared.ts";

const ALL = Object.keys(NOTICE_TYPES);
/** 不出現在對話裡的種類（早上的待辦提醒：待辦本身就在「報名與審核」最下面）。 */
export const HIDDEN = ALL.filter((k) => noticeDef(k)!.hidden);
export const isHelper = (v: unknown): v is NoticeHelper => (NOTICE_HELPERS as readonly unknown[]).includes(v);

type Where = { sql: string; list: string };
const at = (h: NoticeHelper) => ALL.filter((k) => !HIDDEN.includes(k) && helperOf(k) === h);
const where = (not: "" | "NOT ", types: string[]): Where => ({ sql: `type ${not}IN (SELECT value FROM json_each(?))`, list: JSON.stringify(types) });
/** 報名與審核寫成「不是另外兩位的」：以前搬過來、已經沒有登記的種類也在裡面，才不會有一則永遠看不到、數字永遠消不掉。 */
const WHERE: Record<NoticeHelper, Where> = { comment: where("", at("comment")), line: where("", at("line")), task: where("NOT ", [...at("comment"), ...at("line"), ...HIDDEN]) };
/** 這一位的通知（要接一個參數 list）；不指定哪一位＝全部。 */
export const typesOf = (h: NoticeHelper | null): Where => (h ? WHERE[h] : where("NOT ", HIDDEN));

/** 早上的待辦提醒、分不出來的，點了到「報名與審核」。 */
export const TODO_HOME = helperPath("task");
/** 沒有寫要去哪裡的通知，點了到他那位 AI助理；好幾則不同位的合在一起，就到聊天首頁（每一位旁邊都有數字）。 */
export function noticeHome(types: string[]): string {
  const who = new Set(types.map(helperOf));
  return who.size === 1 ? helperPath([...who][0]!) : "/chat";
}

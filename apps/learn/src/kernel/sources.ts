/**
 * 各區登記的「待辦」「主動提醒」「每月報告的段落」（domain.ts 的 todos、watches、report）。App 啟動時收在這裡，
 * 通知那一區和管理中心的「今天」從這裡拿，不用互相引用。
 */
import type { DocHit, MemberKind, NoticeType, Todo, WatchItem } from "../shared.ts";
import type { Base } from "./base.ts";
import type { Ctx } from "./ctx.ts";

/** 一種要人處理的事（報名待審核、留言被檢舉…）。 */
export type TodoSource = {
  kind: string;
  /** 「報名待審核」。 */
  label: string;
  /** 「筆」：早上那一則會寫「3 筆報名待審核」。 */
  unit: string;
  /** 「今天」那張卡片左上角的圖示（"ph-ticket-fill"、"ph-users-fill"、"ph-tag-fill"…）和顏色（green red blue purple orange teal gray）。 */
  icon?: string;
  tint?: string;
  /** 沒有人在等、不急的：排在別的後面。 */
  later?: true;
  /** 這位會員現在要處理的（放最久的在前面）；輪不到他的回 { n: 0, items: [] }。 */
  mine: (c: Ctx) => Promise<{ n: number; items: Todo[]; /** 很多件時，可以一次處理完的那一頁。 */ link?: string }>;
  /** 全部還沒處理的：編號、什麼時候來的、由誰處理。早上的提醒用；最多給 2000 件。 */
  waiting: (b: Base) => Promise<{ id: string; at: string; to: readonly string[] }[]>;
};
/** 主動提醒的一種：有新的狀況就用通知告訴超級管理員一次。規則見 domains/notices/owner.ts。 */
export type Watch = Pick<WatchItem, "kind" | "group" | "label" | "desc" | "link"> & {
  /** 同一種至少隔幾小時才發下一則（一陣子內陸續冒出來的併在一起）；不寫＝0。 */
  gapH?: number;
  /** 幾小時查一次；不寫＝每小時。查起來貴的才寫。 */
  everyH?: number;
  /** 要用自己的通知種類（例如要寄 Email 的）；不寫＝「主動提醒」。 */
  type?: NoticeType;
  /** 通知的標題；n＝新的有幾筆。 */
  title: (n: number) => string;
  /** 一鍵處理（例如全部再試一次）：做完這一種就先歸零，下次檢查再重新算。回一句話。 */
  fix?: { label: string; run: (c: Ctx) => Promise<string> };
  /** 目前還在的每一筆：k＝認得出同一筆的代號、label＝給人看的（可以空白）。查不到就丟錯誤，不可以回空的。 */
  run: (b: Base) => Promise<{ k: string; label: string }[]>;
};

/** 每週學習報告裡由別區算的段落；還沒有人登記＝那一段不出現，信照寄。from、to＝那一週的起訖（ISO）。 */
export type ReportParts = {
  /** 短影音那一套推薦：這個月看了幾支短影音、替他挑 n 支（看過的不挑、一門課最多一支）。 */
  reels?: (b: Base, o: { members: string[]; from: string; to: string; n: number }) => Promise<Map<string, { seen: number; picks: { lesson: string; why: string }[] }>>;
  /** 這個月的熱門教材，三種身分各一份（最熱門的在前面）。 */
  hot?: (b: Base, o: { from: string; to: string; n: number }) => Promise<Record<MemberKind, string[]>>;
  /** 這個月拿到的徽章名稱（最難的在前面）。 */
  badges?: (b: Base, o: { members: string[]; from: string; to: string }) => Promise<Map<string, string[]>>;
  /** 一句學習金句。 */
  quote?: (b: Base) => Promise<string>;
};

/** 搜尋的加強版（逐字稿、文件裡的字）：由管那份資料的區登記；沒有人登記就不列那一塊。 */
export type Seek = {
  /** 影片裡講過這句話：哪一筆教材、第幾秒、那句話。最像的在前面。 */
  lines?: (c: Ctx, q: string, n: number) => Promise<{ lesson: string; sec: number; text: string }[]>;
  /** 教材的檔案裡寫過這句話：哪一筆教材的哪一份檔案、第幾頁、那一段。 */
  pages?: (c: Ctx, q: string, n: number) => Promise<DocHit[]>;
};

let todos: readonly TodoSource[] = [];
let watches: readonly Watch[] = [];
let parts: ReportParts = {};
export function knowSources(list: readonly { name: string; todos?: TodoSource[]; watches?: Watch[]; report?: ReportParts }[]): void {
  const one = <T extends { kind: string }>(all: T[], what: string): T[] => {
    const seen = new Set<string>();
    for (const x of all) {
      if (seen.has(x.kind)) throw new Error(`${what}「${x.kind}」登記了兩次`);
      seen.add(x.kind);
    }
    return all;
  };
  todos = one(list.flatMap((d) => d.todos ?? []), "待辦");
  watches = one(list.flatMap((d) => d.watches ?? []), "主動提醒");
  parts = Object.assign({}, ...list.map((d) => d.report ?? {})) as ReportParts;
}
export const todoSources = (): readonly TodoSource[] => todos;
export const watchSources = (): readonly Watch[] => watches;
export const reportParts = (): ReportParts => parts;

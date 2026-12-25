/**
 * 各區登記的「待辦」和「主動提醒」（domain.ts 的 todos、watches）。App 啟動時收在這裡，
 * 通知那一區（早上的提醒、主動提醒）和管理中心的「今天」從這裡拿，不用互相引用。
 */
import type { Todo, WatchItem } from "../shared.ts";
import type { Base } from "./base.ts";
import type { Ctx } from "./ctx.ts";

/** 一種要人處理的事（報名待審核、留言被檢舉…）。 */
export type TodoSource = {
  kind: string;
  /** 「報名待審核」。 */
  label: string;
  /** 「筆」：早上那一則會寫「3 筆報名待審核」。 */
  unit: string;
  /** 這位會員現在要處理的（放最久的在前面）；輪不到他的回 { n: 0, items: [] }。 */
  mine: (c: Ctx) => Promise<{ n: number; items: Todo[] }>;
  /** 全部還沒處理的：編號、什麼時候來的、由誰處理。早上的提醒用；最多給 2000 件。 */
  waiting: (b: Base) => Promise<{ id: string; at: string; to: readonly string[] }[]>;
};
/** 主動提醒的一種：有新的狀況就用通知告訴超級管理員一次。規則見 domains/notices/owner.ts。 */
export type Watch = Pick<WatchItem, "kind" | "group" | "label" | "desc" | "link"> & {
  /** 同一種至少隔幾小時才發下一則（一陣子內陸續冒出來的併在一起）；不寫＝0。 */
  gapH?: number;
  /** 幾小時查一次；不寫＝每小時。查起來貴的才寫。 */
  everyH?: number;
  /** 通知的標題；n＝新的有幾筆。 */
  title: (n: number) => string;
  /** 目前還在的每一筆：k＝認得出同一筆的代號、label＝給人看的（可以空白）。查不到就丟錯誤，不可以回空的。 */
  run: (b: Base) => Promise<{ k: string; label: string }[]>;
};

let todos: readonly TodoSource[] = [];
let watches: readonly Watch[] = [];
export function knowSources(list: readonly { name: string; todos?: TodoSource[]; watches?: Watch[] }[]): void {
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
}
export const todoSources = (): readonly TodoSource[] => todos;
export const watchSources = (): readonly Watch[] => watches;

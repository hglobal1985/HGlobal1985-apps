/**
 * 外框留給各區放東西的位置。外框不可以直接引用任何一區的程式（第一次下載會變大），所以反過來：各區準備好了自己放進來。
 */
import type { ReactNode } from "react";
import { createStore } from "@kit/store";
import type { TabKey } from "@shared/routes.ts";

/** 分頁列上方那一條（迷你播放器）。短影音頁不會顯示。 */
export const dock = createStore<ReactNode>(null);
/** 分頁上的紅色數字：badges.set((b) => ({ ...b, chat: 3 }))。 */
export const badges = createStore<Partial<Record<TabKey, number>>>({});
/** 有一區要佔滿整個畫面時（全螢幕播放、編輯工作室），暫時收起分頁列。值是「誰要的」。 */
export const full = createStore<readonly string[]>([]);
export const wantFull = (who: string, on: boolean): void => full.set((l) => (on ? [...l.filter((x) => x !== who), who] : l.filter((x) => x !== who)));
/** 目前停在哪一個分頁（分頁列上面疊了別的頁時，亮的還是它）。 */
export const tabNow = createStore<TabKey | null>(null);
/** 平常等手機有空才跑的小程式（always.tsx），這一頁現在就要：課程頁一打開就要播放器。 */
export const early = createStore<readonly string[]>([]);
export const needNow = (name: string): void => early.set((l) => (l.includes(name) ? l : [...l, name]));
/** 還有幾頁的程式正在下載。 */
export const loadingPages = createStore(0);

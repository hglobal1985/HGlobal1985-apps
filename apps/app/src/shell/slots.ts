/**
 * 外框留給各區放東西的位置。外框不可以直接引用任何一區的程式（第一次下載會變大），所以反過來：各區準備好了自己放進來。
 */
import type { ReactNode } from "react";
import { createStore, tabKv } from "@kit/store";
import type { TabKey } from "@shared/routes.ts";

/** 分頁列上方那一條（迷你播放器）。短影音頁不會顯示。 */
export const dock = createStore<ReactNode>(null);
/** 分頁上的紅色數字：badges.set((b) => ({ ...b, chat: 3 }))。 */
export const badges = createStore<Partial<Record<TabKey, number>>>({});
/** 有一區要佔滿整個畫面時（全螢幕播放、編輯工作室），暫時收起分頁列。值是「誰要的」。 */
export const full = createStore<readonly string[]>([]);
export const wantFull = (who: string, on: boolean): void => full.set((l) => (on ? [...l.filter((x) => x !== who), who] : l.filter((x) => x !== who)));
/** 目前停在哪一個分頁（分頁列上面疊了別的頁時，亮的還是它）。記在這個瀏覽器分頁，重新整理以後還是同一顆亮著。 */
export const tabNow = createStore<TabKey | null>((tabKv.get("hg_tab") as TabKey) || null);
tabNow.subscribe(() => tabKv.set("hg_tab", tabNow.get() ?? ""));
/** 首頁還沒按過、但是程式和資料都到了：先在背後畫好藏著，按過去就是現成的（pages.web.tsx）。 */
export const ahead = createStore(false);
/** 人還在分頁自己那一頁，可是已經不是一開始的樣子（換了分類、打了搜尋字、滑到第 2 支）：那一頁用 useAway() 說一聲，分頁列會多一個返回小箭頭。 */
export const aways = createStore<Partial<Record<TabKey, boolean>>>({});
/** 平常等手機有空才跑的小程式（always.tsx），這一頁現在就要：課程頁一打開就要播放器。 */
export const early = createStore<readonly string[]>([]);
export const needNow = (name: string): void => early.set((l) => (l.includes(name) ? l : [...l, name]));
/** 還有幾頁的程式正在下載。 */
export const loadingPages = createStore(0);

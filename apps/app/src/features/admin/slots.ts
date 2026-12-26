/** 管理中心外框留給各區的位置：房間上的紅色數字、打開搜尋、打開新增。 */
import { createStore } from "@kit/store";
import type { Room } from "@shared/pages/index.ts";

/** roomCounts.set((c) => ({ ...c, today: 9 })) */
export const roomCounts = createStore<Partial<Record<Room, number>>>({});
/** 現在打開哪一個面板：find 找東西、add 新增內容。任何地方都可以 `panel.set("add")`。 */
export const panel = createStore<"find" | "add" | null>(null);

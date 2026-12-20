import { useSyncExternalStore } from "react";
import type { SelectAction } from "@/ui/select-toolbar";
import { getLockerClip, onLockerClip, type LockerClip } from "./locker-select";

/**
 * 檔案類頁面（LINE 雲頻道、課程檔案下載）多選工具列的「按鈕清單」。
 * 工具列本身（外觀、✕ 離開、已選 N 個、全選、貼上列）已搬到全站共用模組 `packages/ui/src/ui/select-toolbar.tsx`
 * 的 `SelectToolbar`／`SelectPasteBar`（杜杜龍 2026-12-20），選取狀態用 `lib/select-mode.ts` 的 `useSelectMode`；這裡只剩檔案專用的按鈕組合。
 */
export type SelectAct = SelectAction;

/**
 * 多選操作的共用按鈕（杜杜龍 2026-12-19「課程檔案下載＆LINE雲頻道，雙方要使用同一套的模組元件」）：
 * 誰看得到、搬移、分享、改名、刪除——兩邊一律用這一份（名稱、圖示、順序、灰色原因都一樣），各自只多一顆自己的（課程檔案下載＝品牌、雲頻道＝剪下），一排固定 6 顆。
 * extra＝自己那一顆；at＝插在第幾顆（0＝最前面）。
 */
export const SELECT_RENAME_ONE = "一次只能改一個檔案的名稱";
export function selectActs(o: { count: number; shareMax: number; levelOff?: string; extra?: SelectAct; at?: number; onLevel: () => void; onMove: () => void; onShare: () => void; onRename: () => void; onDelete: () => void }): SelectAct[] {
  const list: SelectAct[] = [
    { key: "level", label: "誰看得到", icon: "eye-outline", off: o.levelOff, onPress: o.onLevel },
    { key: "move", label: "搬移", icon: "folder-open-outline", onPress: o.onMove },
    { key: "share", label: "分享", icon: "share", off: o.count > o.shareMax ? `一次最多分享 ${o.shareMax} 個` : undefined, onPress: o.onShare },
    { key: "rename", label: "改名", icon: "create-outline", off: o.count > 1 ? SELECT_RENAME_ONE : undefined, onPress: o.onRename },
    { key: "delete", label: "刪除", icon: "trash-outline", danger: true, onPress: o.onDelete },
  ];
  if (o.extra) list.splice(Math.max(0, Math.min(list.length, o.at ?? 0)), 0, o.extra);
  return list;
}

/** 目前剪下的檔案（換頁、換資料夾都還在；畫面跟著更新）。 */
export const useLockerClip = (): LockerClip | null => useSyncExternalStore(onLockerClip, getLockerClip, getLockerClip);

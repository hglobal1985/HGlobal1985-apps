/**
 * 繳作業系統的「畫面風格」登錄表（杜杜龍 2026-12-01：保留上一款風格，之後會陸續增加新風格）。
 * **風格是每份作業的設定，只有該作業的管理員能指定（作業設定頁「畫面風格」），學員不能切換**（杜杜龍 2026-12-01 更正）。
 * 學員的畫面風格＝他目前進入的那份作業的風格：進入作業或作業項目時呼叫 useApplyTheme(theme)，並記下最後一次的風格，
 * 這樣首頁、信箱、「我的」等不屬於單一作業的頁面也沿用最近用過的風格（第一次沒有紀錄就用預設）。
 *
 * 新增一款風格的做法（照 docs/rules/check-app.md「多風格系統」）：
 * 1. 這裡的 THEMES 加一筆（id、名稱、說明）；ThemeId 型別加上 id。
 * 2. theme/tokens.ts 的 PALETTES 加一組顏色。
 * 3. farm/pixel-box.tsx（方框與按鈕）、farm/ui.tsx（橫幅、田地）、farm/scenes.tsx（登入畫面）、kit.tsx（標籤、進度條、輸入框）
 *    各補這個 id 的分支；素材放 farm/vec.tsx（向量）或 farm/art.ts（像素），沒畫的素材會自動用像素風素材頂替。
 * 風格存在伺服器（activities.theme，後端 THEME_IDS 也要加）；這支裝置只記「最近用過的風格」避免開啟時閃一下。
 */
import { useEffect, useSyncExternalStore } from "react";
import { THEME_IDS, type ThemeId } from "@check/contract";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export type { ThemeId };
export const THEMES: { id: ThemeId; name: string; note: string }[] = [
  { id: "garden", name: "花園手帳", note: "牛皮紙桌面、包裝紙與緞帶、紙卡片，種花的溫暖手作感" },
  { id: "pixel", name: "像素農場", note: "16 位元像素風的農場，田地、作物、金幣" },
];
export const DEFAULT_THEME: ThemeId = "garden";
const KEY = "check.theme.v1";

let current: ThemeId = DEFAULT_THEME;
const listeners = new Set<() => void>();
const valid = (v: unknown): v is ThemeId => (THEME_IDS as readonly unknown[]).includes(v);

export const getFarmTheme = (): ThemeId => current;
export function setFarmTheme(id: ThemeId): void {
  if (!valid(id) || id === current) return;
  current = id;
  listeners.forEach((l) => l());
  void save(id);
}
async function save(id: ThemeId): Promise<void> {
  try {
    if (Platform.OS === "web") window.localStorage.setItem(KEY, id);
    else await SecureStore.setItemAsync(KEY, id);
  } catch {
    /* 存不起來就下次開啟時用預設，不影響使用 */
  }
}
/** 啟動時讀回上次的選擇（根版面呼叫一次）。 */
export async function loadFarmTheme(): Promise<void> {
  try {
    const v = Platform.OS === "web" ? window.localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    if (valid(v) && v !== current) {
      current = v;
      listeners.forEach((l) => l());
    }
  } catch {
    /* 讀不到就用預設 */
  }
}
// 網頁版：同步讀一次，避免畫面先閃一下預設風格
if (Platform.OS === "web") {
  try {
    const v = window.localStorage.getItem(KEY);
    if (valid(v)) current = v;
  } catch {
    /* ignore */
  }
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useFarmTheme = (): ThemeId => useSyncExternalStore(subscribe, getFarmTheme, getFarmTheme);

/** 進入某份作業（或作業項目）時，把畫面風格換成該作業的風格。theme 還沒載入（undefined）就不動。 */
export function useApplyTheme(theme: ThemeId | undefined): void {
  useEffect(() => {
    if (theme) setFarmTheme(theme);
  }, [theme]);
}

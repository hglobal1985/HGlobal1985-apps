/**
 * 繳作業系統的「佈景主題」登錄表（杜杜龍 2026-12-01：保留上一款風格，之後會陸續增加新風格）。
 * **風格是每份作業的設定，只有該作業的管理員能指定（作業設定頁「佈景主題」），學員不能切換**（杜杜龍 2026-12-01 更正）。
 * 學員的佈景主題＝他目前進入的那份作業的風格：進入作業或作業項目時呼叫 useApplyTheme(theme)，並記下最後一次的風格，
 * 這樣首頁、信箱、「我的」等不屬於單一作業的頁面也沿用最近用過的風格（第一次沒有紀錄就用預設）。
 *
 * 新增一款風格的做法（照 docs/rules/homework-app.md「多風格系統」）：
 * 1. 這裡的 THEMES 加一筆（id、名稱、說明）；ThemeId 型別加上 id。
 * 2. theme/tokens.ts 的 PALETTES 加一組顏色。
 * 3. farm/pixel-box.tsx（方框與按鈕）、farm/ui.tsx（橫幅、田地）、farm/scenes.tsx（登入畫面）、kit.tsx（標籤、進度條、輸入框）
 *    各補這個 id 的分支；素材放 farm/vec.tsx（向量）或 farm/art.ts（像素），沒畫的素材會自動用像素風素材頂替。
 * 風格存在伺服器（activities.theme，後端 THEME_IDS 也要加）；這支裝置只記「最近用過的風格」避免開啟時閃一下。
 */
import { createContext, createElement, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { THEME_IDS, type ThemeId } from "@homework/contract";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export type { ThemeId };
export const THEMES: { id: ThemeId; name: string; note: string }[] = [
  { id: "ada", name: "美國總部亞達城", note: "蠟筆手繪的亞達城空拍廣場：交誼廳、地球雕塑與石牆花壇，每堂作業是一塊花圃；沒有底部選單，功能都收進交誼廳（國旗飄揚）" },
];

/**
 * 「紙卡系」風格（花園手帳、水彩藍天）共用同一套畫法（圓角紙卡、車線、向量素材），只是換顏色；
 * 這裡集中放各風格的顏色，元件用 useSkin() 讀，不要在元件裡寫死顏色。像素農場是另一套畫法（paper＝false）。
 */
export type Skin = {
  paper: boolean;
  hand: boolean; // 手繪感（蠟筆塗鴉）：粗深色外框、不規則圓角、硬邊陰影，不用車線
  table: string; // 桌面（頁面底色）
  edge: string; // 紙卡邊
  stitch: string; // 車線
  cream: string; // 紙卡底
  wood: string; // 次要紙卡底
  accent: string; // 主要按鈕／選中
  accentEdge: string;
  petal: string; // 進度條亮起
  petalEdge: string;
  track: string; // 進度條底
  trackEdge: string;
  muted: string; // 次要文字
  soil: string; // 花壇木板
  soilEdge: string;
  scene: [string, string, string, string]; // 溫室橫幅：背景、玻璃、玻璃線、地板
};
const SKINS: Record<ThemeId, Skin> = {
  // 美國總部亞達城（2026-12-02）：沿用蠟筆塗鴉的手繪畫法與顏色，首頁與交誼廳另有專屬版面（farm/ada-*.tsx）
  ada: { paper: true, hand: true, table: "#fff9e0", edge: "#4a3a5a", stitch: "#4a3a5a", cream: "#fffdf0", wood: "#fff2b8", accent: "#ff6f91", accentEdge: "#b8345a", petal: "#6fd070", petalEdge: "#2a8a38", track: "#ffffff", trackEdge: "#4a3a5a", muted: "#7a6a8a", soil: "#d9964a", soilEdge: "#a8662a", scene: ["#a9d6ff", "#e8f4ff", "#4a3a5a", "#6fd070"] },
};
/** 蠟筆系畫法（蠟筆塗鴉、美國總部亞達城）共用同一套向量素材與紙卡配色。 */
export const crayonLike = (_id: ThemeId): boolean => true;
export const skinOf = (id: ThemeId): Skin => SKINS[id];
export const DEFAULT_THEME: ThemeId = "ada";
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
const ScopeCtx = createContext<ThemeId | null>(null);
/**
 * 把一小塊畫面固定成某個風格（不管全站目前用哪一款）：首頁的每張作業卡用它，各自顯示自己那份作業的風格，
 * 學員同時在不同風格的作業時不會全部跟著「最後進入的那份」。裡面所有農場元件與顏色都會跟著這個風格。
 */
export function ThemeScope({ theme, children }: { theme: ThemeId; children: ReactNode }) {
  return createElement(ScopeCtx.Provider, { value: valid(theme) ? theme : null }, children);
}
export const useSkin = (): Skin => SKINS[useFarmTheme()];
export const useFarmTheme = (): ThemeId => {
  const scoped = useContext(ScopeCtx);
  const global = useSyncExternalStore(subscribe, getFarmTheme, getFarmTheme);
  return scoped ?? global;
};

/** 進入某份作業（或作業項目）時，把佈景主題換成該作業的風格。theme 還沒載入（undefined）就不動。 */
export function useApplyTheme(theme: ThemeId | undefined): void {
  useEffect(() => {
    if (theme) setFarmTheme(theme);
  }, [theme]);
}

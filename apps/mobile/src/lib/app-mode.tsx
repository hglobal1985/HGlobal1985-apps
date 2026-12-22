import type { ReactNode } from "react";
import { useElderOn } from "@/lib/elder-mode";

/**
 * 使用模式設定檔（杜杜龍 2026-11-24：為了長期修改維護穩定，兩種模式的差異全部集中在這一個檔案）。
 *
 * 「至尊模式」（長輩大字簡易版）與「超派模式」（完整版）要顯示哪些分頁、哪些功能、用哪一種版面，
 * 一律寫在下面的 MODE_PROFILES，畫面只問「這個功能在目前模式開不開」（useFeature）或「目前用哪種版面」（useModeProfile），
 * 不可以在畫面裡自己寫「如果是至尊模式就…」。要調整某個模式隱藏／顯示什麼，只改這裡的 true／false。
 * 新增進階功能時：在 FeatureKey 加一個名字、兩個模式各填 true／false，元件入口用 useFeature 或 <ModeGate> 擋住。
 * 模式開關本身與字體倍數的儲存在 lib/elder-mode.ts；字體放大的套用在 lib/global-scale.ts。
 */

/** 可以依模式開關的功能。 */
export type FeatureKey =
  /** 加入我的最愛（課程頁上方、清單列）。 */
  | "addToList"
  /** 課程頁留言板。 */
  | "comments"
  /** 學習成就（學習中頁上方的小樹苗徽章列）。 */
  | "achievements"
  /** 設定頁的「我的最愛」入口。 */
  | "myLists"
  /** 設定頁的「管理」區。 */
  | "manageSection"
  /** 課程頁管理員的「編輯」模式。 */
  | "adminEdit"
  /** 右下角「＋新增」浮動鈕（新增教材、課程…）。 */
  | "addButton"
  /** 學習中頁的「系列」篩選（杜杜龍 2026-11-24：至尊模式拿掉）。 */
  | "seriesFilter"
  | "meFinished"
  /** 設定頁的「刪除帳號」鈕（杜杜龍 2026-11-24：至尊模式移除，超派模式仍有——上架商店規定 App 內要有刪除帳號入口）。 */
  | "deleteAccount";

/**
 * 每個功能鍵給人看的名稱與說明（設定 › 至尊模式功能總覽用；新增 FeatureKey 時一定要補一筆，型別會強制）。
 * why＝至尊模式沒開時的原因（只在關閉時顯示）。
 */
export const FEATURE_INFO: Record<FeatureKey, { label: string; where: string; why?: string }> = {
  comments: { label: "留言", where: "課程頁「留言」分頁（和超派同一個留言板）、「我」頁的「留言」格" },
  addToList: { label: "加入我的最愛", where: "課程頁上方、教材列的「加入最愛」鈕", why: "杜杜龍 2026-12-15 指定至尊版關閉" },
  myLists: { label: "我的最愛", where: "「我」頁的「我的最愛」格", why: "杜杜龍 2026-12-15 指定至尊版關閉" },
  achievements: { label: "學習成就", where: "「我」頁的「成就」格、學習中頁上方的小樹苗徽章列", why: "杜杜龍 2026-12-15 指定至尊版關閉" },
  meFinished: { label: "已完成", where: "「我」頁的「已完成」格", why: "杜杜龍 2026-12-07 指定至尊版不要" },
  seriesFilter: { label: "系列篩選", where: "學習中頁的「系列」篩選", why: "大字版面放不下，至尊版用一欄清單" },
  manageSection: { label: "管理功能", where: "設定頁的管理區（所有管理功能頁）", why: "管理工作留在超派版做" },
  adminEdit: { label: "編輯模式", where: "課程頁管理員的「編輯」", why: "管理工作留在超派版做" },
  addButton: { label: "右下角＋新增", where: "新增教材、課程的浮動鈕", why: "管理工作留在超派版做" },
  deleteAccount: { label: "刪除帳號", where: "帳號頁的「刪除帳號」鈕", why: "杜杜龍 2026-11-24 指定至尊版移除（避免長輩誤按）" },
};

/** 底部主選單的分頁（模式鍵固定在最右邊，不在這裡）。 */
export type TabKey = "home" | "search" | "courses" | "learning" | "notices" | "settings";

export type ModeProfile = {
  key: "elder" | "super";
  /** 模式名稱（主選單模式鍵的文字、提示文字）。 */
  name: string;
  /** 底部主選單要顯示的分頁（依序）。 */
  tabs: TabKey[];
  /** 課程分頁：bigList＝大字課程清單；classic＝寰宇大學。 */
  courses: "bigList" | "classic";
  /** 課程頁：twoTabs＝上課／介紹兩頁；classic＝原本的課程頁。 */
  coursePage: "twoTabs" | "classic";
  /** 底部主選單放大（固定大小，不跟字體倍數）。 */
  bigNav: boolean;
  /** 頁面大標題（標題、未讀數、右側按鈕）上下堆疊，不橫擠（字放大後標題才不會被擠成一字一行）。 */
  stackHeaders: boolean;
  /** 大字版面（至尊）：清單一欄由上往下、內文直接展開、不顯示頁面大標題，篩選改用大標籤／大下拉（通知、學習中…）。 */
  bigLayout: boolean;
  /** 字體可以自訂、可以跟著手機字體。 */
  fontAdjustable: boolean;
  /** 離開這個模式前要先確認（防誤按）。 */
  confirmLeave: boolean;
  /** 上拉選單的呈現方式：sheet＝從下方拉出的面板；page＝整頁顯示（至尊模式一律禁止上拉選單，杜杜龍 2026-11-24）。 */
  sheets: "sheet" | "page";
  /** 按模式鍵：page＝進入整頁的模式頁（/mode）；switch＝直接切到另一個模式。 */
  modeKey: "page" | "switch";
  features: Record<FeatureKey, boolean>;
};

export const MODE_PROFILES: Record<ModeProfile["key"], ModeProfile> = {
  // 至尊模式（杜杜龍 2026-11-24，B 方案）：長輩大字簡易版。
  elder: {
    key: "elder",
    name: "至尊",
    // 主選單順序兩個模式一樣（杜杜龍 2026-12-18）：首頁、搜尋、課程、聊天、我、設定；模式切換鍵已移進「設定」。
    tabs: ["search", "courses", "home", "learning", "notices", "settings"], // 主選單順序（杜杜龍 2026-12-22）：搜尋、課程、短影音、我、聊天、設定；兩個模式一樣，開 App 仍落在短影音（/）
    courses: "bigList",
    coursePage: "twoTabs",
    bigNav: true,
    stackHeaders: true,
    bigLayout: true,
    fontAdjustable: true,
    confirmLeave: true,
    sheets: "page",
    modeKey: "page",
// 杜杜龍 2026-12-15：「把超派的功能同步給至尊也能使用」先打開我的最愛、留言、成就；同日改成「成就和我的最愛關閉」，只留留言。
    // 管理類（新增、管理、編輯、系列篩選）留在超派版做；「已完成」宮格（2026-12-07）與刪除帳號（2026-11-24）是杜杜龍明確指定至尊不要的。
    // 目前開了哪些：設定 › 至尊模式功能總覽（app/admin/elder-features.tsx，只能看，讀這裡的設定自動產生）。
    features: { addToList: false, comments: true, achievements: false, myLists: false, manageSection: false, adminEdit: false, addButton: false, seriesFilter: false, meFinished: false, deleteAccount: false },
  },
  // 超派模式：原本的完整版。
  super: {
    key: "super",
    name: "超派",
    tabs: ["search", "courses", "home", "learning", "notices", "settings"], // 主選單順序（杜杜龍 2026-12-22）：搜尋、課程、短影音、我、聊天、設定；兩個模式一樣，開 App 仍落在短影音（/）
    courses: "classic",
    coursePage: "classic",
    bigNav: false,
    stackHeaders: false,
    bigLayout: false,
    fontAdjustable: false,
    confirmLeave: false,
    sheets: "sheet",
    modeKey: "switch",
    features: { addToList: true, comments: true, achievements: true, myLists: true, manageSection: true, adminEdit: true, addButton: true, seriesFilter: true, meFinished: true, deleteAccount: true },
  },
};

/** 目前模式的設定檔。 */
export function useModeProfile(): ModeProfile {
  return MODE_PROFILES[useElderOn() ? "elder" : "super"];
}

/** 這個功能在目前模式有沒有開。 */
export function useFeature(key: FeatureKey): boolean {
  return useModeProfile().features[key];
}

/** 包住某個功能：目前模式沒開就不顯示（元件也不會掛載、不會抓資料）。 */
export function ModeGate({ feature, children }: { feature: FeatureKey; children: ReactNode }) {
  return useFeature(feature) ? <>{children}</> : null;
}

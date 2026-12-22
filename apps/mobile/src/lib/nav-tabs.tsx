import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { getCoursesHome, onCoursesHome, requestCoursesReset } from "@/lib/courses-reset";
import { requestHomeReset, useTabAway } from "@/lib/home-reset";
import { lastTab, rememberTab, tabKeyOf } from "@/lib/nav-current";
import { MODE_PROFILES } from "@/lib/app-mode";
import { currentModeKey } from "@/lib/elder-mode";
import { switchToElder } from "@/features/elder/mode-actions";
import { useUnreadCount } from "@/state/unread";
import { ReelsIcon } from "@/ui/reels-icon";
import { UniversityIcon } from "@/ui/university-icon";
import type { NavHint, NavTab } from "@/ui/nav-types";

/**
 * 行動大學的底部主選單設定（共用 BottomBar 讀這裡；杜杜龍 2026-11-26 拆出來，外觀與動畫在 packages/ui/src/ui/bottom-bar.tsx）。
 * 要改分頁、圖示、點擊行為只改這個檔案；要改選單外觀改共用元件（兩個 App 一起變）。
 */

/** 短網址（/縮寫）：單層路徑且不是網站固定頁面。 */
const FIXED = new Set(["/search", "/chat", "/me", "/mode", "/learning", "/notices", "/achievements", "/orders", "/courses", "/finder", "/album", "/admin", "/settings", "/auth", "/line-bind", "/locker-join"]);
/**
 * 會員個人頁（/TW9475831 會員編號網址、/speaker12 上台者臨時網址）不是課程頁（杜杜龍 2026-12-07 回報「選單卡住」）：
 * 以前被當成課程分頁的短網址記住，之後按「課程」就跑去自己的個人頁、又被轉回「我」，看起來像卡住。
 */
const isMemberPage = (p: string) => /^\/[a-z]{2}\d{3,20}$/i.test(p) || /^\/speaker\d+$/i.test(p) || p === "/people";
const isShortLink = (p: string) => /^\/[a-z0-9-]{2,30}$/i.test(p) && !FIXED.has(p) && !isMemberPage(p);
const coursesMatch = (p: string) => p === "/courses" || p === "/finder" || p.startsWith("/finder/") || p === "/album" || p.startsWith("/album/") || p.startsWith("/locker/") || p.startsWith("/course/") || p.startsWith("/series/") || isShortLink(p);

/**
 * 課程分頁最後停留的頁面（杜杜龍 2026-11-23）：在課程分頁裡（寰宇大學、系列、課程內頁、短網址…）看到哪一頁，就記住；
 * 切到其他分頁再按「課程」會回到那一頁；人已經在課程分頁裡再按一次「課程」，才回到課程首頁（所有系列）。
 * 只記在這次開啟期間（記憶體），不存裝置。只記導覽套件的路徑（不用網址列：課程頁自己會把網址列改成中心短網址等，拿去導覽會卡住，杜杜龍 2026-11-23）。
 */
let lastCoursesHref: string | null = null;

export const MODE_PAGE = "/mode";
/** 主選單最右邊的「超派／至尊」模式鍵已移除（杜杜龍 2026-12-18）：切換改在「設定」頁裡。 */
export const SHOW_MODE_KEY = false;

export const NAV_TABS: NavTab[] = [
  {
    key: "home",
    href: "/",
    // 底部主選單「首頁」改叫「短影音」（杜杜龍 2026-12-22，超派、至尊都一樣）；圖示＝杜杜龍挑的第 16 款「幼苗＋播放」（ui/reels-icon.tsx）。
    title: "短影音",
    icon: "home-outline",
    active: "home",
    renderIcon: (size, color, on) => <ReelsIcon size={size} color={color} active={on} />,
    match: (p) => p === "/",
    // 已經在首頁再按一次首頁＝清掉首頁狀態、回到預設值（杜杜龍 2026-11-25）。
    onPress: (on) => {
      if (on) requestHomeReset();
      router.navigate("/");
    },
  },
  // 搜尋（杜杜龍 2026-12-18）：大搜尋框＋大麥克風，可以先選搜尋類型（features/search/search-tab.tsx）。
  // 主選單「搜尋、聊天、我、設定」也和「課程」一樣：人已經在這個分頁，再按一次＝回到該分頁的首頁（杜杜龍 2026-12-18，lib/home-reset）。
  { key: "search", href: "/search", title: "搜尋", a11y: "搜尋（打字或用說的）", icon: "search-outline", active: "search", match: (p) => p === "/search",
    onPress: (on) => {
      if (on) requestHomeReset("search");
      router.navigate("/search");
    } },
  {
    key: "courses",
    href: "/courses",
    title: "課程",
    a11y: "課程（寰宇大學）",
    icon: "library-outline",
    active: "library",
    renderIcon: (size, color, on) => <UniversityIcon size={size} color={color} active={on} />,
    match: coursesMatch,
    onPress: (on) => {
      if (on) {
        requestCoursesReset();
        router.navigate("/courses");
      } else router.navigate((lastCoursesHref ?? "/courses") as Href);
    },
  },
  { key: "learning", href: "/learning", title: "我", a11y: "我（學習進度、清單、成就）", icon: "person-circle-outline", active: "person-circle", match: (p) => p === "/learning" || p.startsWith("/learn/") || p.startsWith("/my-list"),
    // 點底部「我」（或在「我」頁再點一次）一律回到預設的那一格（杜杜龍 2026-12-12 回報：每次進來都停在上次的 Line儲存櫃）。
    // 明確帶空的 tab，蓋掉上次留在網址的 ?tab=…；其他頁面要直接開某一格，照樣用 /learning?tab=… 連過來。
    onPress: (on) => {
      if (on) requestHomeReset("learning");
      router.navigate({ pathname: "/learning", params: { tab: "", lo: "", lf: "" } } as never);
    } },
  // 「通知」改成「聊天」（杜杜龍 2026-12-18）：分頁代號與網址沿用 notices／/notices（舊通知連結、推播都還連得到）；原本的通知在聊天頁的「系統」分類。
  { key: "notices", href: "/notices", title: "聊天", a11y: "聊天（好友、訊息、系統通知）", icon: "chatbubble-ellipses-outline", active: "chatbubble-ellipses", match: (p) => p === "/notices" || p.startsWith("/chat/"),
    onPress: (on) => {
      if (on) requestHomeReset("chat"); // 聊天首頁切回「全部」、捲回最上面
      router.navigate("/notices");
    } },
  // 設定：超派模式＝設定頁（/me）；至尊模式＝至尊的設定頁（/mode：字體大小、會員資料、換回超派）。模式切換鍵已從主選單移到這兩頁裡（杜杜龍 2026-12-18）。
  {
    key: "settings",
    href: "/me",
    title: "設定",
    icon: "settings-outline",
    active: "settings",
    match: (p) => p === "/me" || p === MODE_PAGE || p.startsWith("/admin") || p.startsWith("/settings"),
    onPress: (on) => {
      if (on) requestHomeReset("settings");
      router.navigate(MODE_PROFILES[currentModeKey()].modeKey === "page" ? MODE_PAGE : "/me");
    },
  },
];


export function useNavTrack(pathname: string): void {
  if (coursesMatch(pathname)) lastCoursesHref = pathname;
  const key = tabKeyOf(pathname, NAV_TABS, null);
  if (key) rememberTab(key);
}

/** 目前亮著的分頁（共用 BottomBar 讀這裡）：檔案頁這類哪個分頁都進得去的頁面，算在「從哪裡進來」的那一個，見 lib/nav-current.ts。 */
export const navCurrent = (pathname: string): string | null => tabKeyOf(pathname, NAV_TABS, lastTab());

/** 行動大學沒有要依身分藏起來的分頁。 */
export function useNavHidden(): string[] {
  return [];
}

export function useNavBadges(): Partial<Record<string, number>> {
  return { notices: useUnreadCount() };
}

/** 特殊配色：原本給「我的書櫃」用（2026-12-15 已移除），行動大學目前沒有特殊配色。 */
export function useNavSkin(): { bg: string; fg: string } | null {
  return null;
}

/** 模式鍵：超派模式＝直接切到至尊模式；至尊模式＝打開模式頁（字體大小、報名紀錄、帳號、換回超派模式）。 */
export function onModeKey(): void {
  if (MODE_PROFILES[currentModeKey()].modeKey === "page") router.navigate(MODE_PAGE);
  else switchToElder();
}

/**
 * 主選單按鈕的返回小箭頭（杜杜龍 2026-12-22 選 B 款，取代 2026-12-08 的黃色泡泡；同日擴大到每一個按鈕）：目前這個分頁只要離開了主頁
 * （進了裡面的頁面，或在主畫面換了分類、打了搜尋字、往下滑了短影音），按鈕右上角就多一個返回小箭頭，回到主頁才消失；不蓋住任何內容。
 * 網址不同就算離開；網址沒變的，由各畫面用 useReportAway(分頁代號, 是否離開) 回報。
 */
export function useNavHint(pathname: string): NavHint | null {
  const [home, setHome] = useState(getCoursesHome());
  useEffect(() => onCoursesHome(setHome), []);
  const tab = NAV_TABS.find((t) => t.key === navCurrent(pathname));
  const away = useTabAway(tab?.key ?? "");
  if (!tab) return null;
  // 設定的主頁：超派＝/me，至尊＝/mode（和按下去會到的頁面一樣）
  const root = tab.key === "settings" && MODE_PROFILES[currentModeKey()].modeKey === "page" ? MODE_PAGE : tab.href;
  const atHome = pathname === root && (tab.key === "courses" ? home.home : !away);
  return atHome ? null : { key: tab.key, text: "再按一次返回主頁" };
}

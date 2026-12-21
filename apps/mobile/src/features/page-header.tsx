import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";
import { HeaderInvite } from "./invite-button";
import { HeaderAddToList } from "./my-lists/add-to-list";
import type { ListRef } from "./my-lists/store";
import type { ShareMedia, ShareParts } from "@/api/client";

/**
 * 有「分享」的頁面共用的上方工具列：標題＋靠右按鈕；分享功能收在「邀請」面板裡（杜杜龍 2026-11-21：上方工具列不再有獨立的分享鈕）。
 * 課程詳細頁、短網址頁（分類／系列）、系列頁都用這一個；要改工具列的按鈕，只改這個檔案，
 * 返回鍵、高度、陰影等整體樣式則在 app/_layout.tsx 的 screenOptions，全站一起連動。
 * path＝要分享的網址路徑（有短網址就傳 /縮寫）。extra＝放在分享左邊的按鈕（例如管理者的「編輯」）。
 */
/** shareParts＝分享文字的名稱段落（系列、卡片；杜杜龍 2026-12-12 統一格式）；不傳＝只用標題。 */
/** backTo＝直接從分享網址進來（沒有上一頁）時，返回鍵要去的上一層頁面（例如課程 → 主辦中心專屬頁）。 */
/** addToList＝這一頁可以「加入我的最愛」的內容（課程卡、教材卡、系列卡…），工具列會多一顆清單圖示（杜杜龍 2026-11-21）。 */
export function PageHeader({ title, path, shareTitle, extra, shareParts, shareMedia, backTo, backAlways, addToList, permPath, beforeInvite, editing, inviteFallback }: { /** 看的人自己沒有邀請碼時，邀請網址沿用的邀請碼（儲存櫃檔案頁＝上傳者的，杜杜龍 2026-12-16）。 */ inviteFallback?: string | null; /** 編輯模式中（杜杜龍 2026-12-13 全站統一）：不顯示「清單」與「邀請」兩顆鈕，只留 extra（編輯／完成等）。 */ editing?: boolean; /** 打開邀請面板前的檢查（回 false 不打開）。 */ beforeInvite?: () => Promise<boolean>; /** 永久網址（/course/流水號）：邀請面板裡收起的備用選項（杜杜龍 2026-12-08）。 */ permPath?: string; addToList?: ListRef; backAlways?: boolean; title: string; path: string; shareTitle?: string; extra?: ReactNode; shareParts?: ShareParts; /** 分享文字標題前面的類型＋長度＋圖示（杜杜龍 2026-12-21）。 */ shareMedia?: ShareMedia | null; backTo?: string }) {
  return (
    <Stack.Screen
      options={{
        title,
        ...({ backTo, backAlways } as object),
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {extra}
            {addToList && !editing ? <HeaderAddToList target={addToList} title={shareTitle ?? title} /> : null}
            {editing ? null : <HeaderInvite title={shareTitle ?? title} path={path} parts={shareParts} media={shareMedia} permPath={permPath} beforeOpen={beforeInvite} inviteFallback={inviteFallback} />}
          </View>
        ),
      }}
    />
  );
}

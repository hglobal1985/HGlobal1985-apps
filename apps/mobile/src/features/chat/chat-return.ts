import { router } from "expo-router";
import { livePrev } from "@/lib/nav-trail";
import type { ElementRef } from "react";
import type { ChatTab } from "@/api/client";
import { Platform, type ScrollViewInstance, type View } from "react-native";

export type ConvRowEl = ElementRef<typeof View>;

/**
 * 聊天室左上角返回（杜杜龍 2026-12-18）：不論從哪裡進入聊天室（聊天首頁、團隊、個人頁、加好友…），
 * 按左上角返回一律回到聊天首頁的「全部」，並把清單捲到剛剛聊天的那一位。
 * 聊天室按返回時記下對話編號；聊天首頁一回到畫面就取走它、切到「全部」、讀完清單後捲過去。
 */
let pending: number | null = null;
let pendingTab: ChatTab = "all";

/** tab＝回去要停在哪個分類（聊天室上方工具列按了分類膠囊；預設「全部」）。 */
export function backToChatHome(convId: number, tab: ChatTab = "all"): void {
  pending = convId > 0 ? convId : -1;
  pendingTab = tab;
  // 剛剛就是從聊天首頁進來的：直接用瀏覽器上一頁（不多留一筆紀錄）；其他地方進來的：換成聊天首頁。
  const prev = livePrev();
  if (Platform.OS === "web" && typeof window !== "undefined" && prev && /^\/notices(\?|$)/.test(prev)) return window.history.back();
  router.replace("/notices" as never);
}

/** 聊天首頁用：回來要停在哪個分類（取一次就回到「全部」）。 */
export function takeReturnTab(): ChatTab {
  const t = pendingTab;
  pendingTab = "all";
  return t;
}

/** 聊天首頁用：取走「剛剛聊天的對話」（取一次就清掉）；-1＝沒有要捲到哪一列、只換分類。 */
export function takeChatReturn(): number | null {
  const v = pending;
  pending = null;
  return v;
}

/** 清單列的編號（網頁版用它找到那一列）。 */
export const convRowId = (id: number): string => `chat-conv-${id}`;

/** 把聊天首頁捲到那一列（大約放在畫面中間）；找不到（例如還沒載入的舊對話）就不動。 */
export function scrollToConv(id: number, row: ConvRowEl | null | undefined, scroller: ScrollViewInstance | null | undefined): void {
  if (Platform.OS === "web") {
    if (typeof document === "undefined") return;
    document.getElementById(convRowId(id))?.scrollIntoView({ block: "center" });
    return;
  }
  const inner = scroller?.getInnerViewNode?.();
  if (!row || !scroller || !inner) return;
  row.measureLayout(inner, (_x, y) => scroller.scrollTo({ y: Math.max(0, y - 160), animated: false }), () => undefined);
}

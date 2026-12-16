import { useNavigation } from "expo-router";
import { useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";
import { markOverlayPop } from "./back-close";
import { sheetPopRecent } from "./sheet-back";
import { choiceSheet } from "@/features/confirm";
import { setUnsavedGuard } from "./unsaved-guard";

/**
 * 「正在處理中，離開就會中斷」的攔截（杜杜龍 2026-12-17：自動取得聲音要等一兩分鐘，誤觸上一頁要先提醒）。
 * busy 為 true 時，按返回、瀏覽器上一頁、手機返回手勢、底部主選單、關閉或重新整理網頁，都會先問「留在這一頁／仍要離開」。
 * 和 `useUnsavedPrompt`（有修改沒存）同一套攔法，只是問的話不同；不是表單、沒有東西要存的等待畫面用這個。
 */
export function useBusyLeavePrompt(busy: boolean, message: string): void {
  const nav = useNavigation();
  const live = useRef({ busy, message });
  live.current = { busy, message };
  const bypass = useRef(false);

  const ask = async (proceed: () => void, onStay?: () => void) => {
    const pick = await choiceSheet({
      title: "還在處理中",
      message: live.current.message,
      options: [
        { key: "stay", label: "留在這一頁", variant: "primary" },
        { key: "leave", label: "仍要離開", variant: "dangerSolid" },
      ],
    });
    if (Platform.OS === "web") await new Promise((r) => setTimeout(r, 450));
    if (pick === "leave") {
      bypass.current = true;
      proceed();
      setTimeout(() => (bypass.current = false), 1000);
    } else onStay?.();
  };

  useEffect(() => {
    if (!busy) return;
    setUnsavedGuard((proceed) => {
      void ask(proceed);
      return false;
    });
    return () => setUnsavedGuard(null);
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () =>
      (nav as unknown as { addListener: (n: string, f: (e: { preventDefault: () => void; data: { action: never } }) => void) => () => void }).addListener("beforeRemove", (e) => {
        if (bypass.current || !live.current.busy) return;
        e.preventDefault();
        void ask(() => nav.dispatch(e.data.action));
      }),
    [nav], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // 網頁：多記一筆瀏覽紀錄，按「上一頁」只退掉這一筆、畫面不動，這時跳出提醒。
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !busy) return;
    let popped = false;
    let active = true;
    const push = () => window.history.pushState({ ...(window.history.state ?? {}), hgBusy: 1 }, "", window.location.href);
    push();
    const onPop = () => {
      if (!active || popped || sheetPopRecent()) return;
      popped = true;
      void ask(
        () => window.history.back(),
        () => {
          popped = false;
          if (active) push();
        },
      );
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      active = false;
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
      if (!popped) {
        markOverlayPop();
        window.history.back();
      }
    };
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (Platform.OS !== "android" || !busy) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      void ask(() => nav.goBack());
      return true;
    });
    return () => sub.remove();
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
}

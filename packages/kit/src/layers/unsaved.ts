/**
 * 填到一半：離開這一頁（返回鈕、上一頁、手勢、切到別的分頁、關分頁）之前先問「發布／放棄／繼續編輯」。
 *   useUnsaved(dirty, { save, discard });
 * 面板裡的表單用 EditSheet，它已經接好了。
 */
import { usePreventRemove, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { isWeb } from "../theme/device";
import { choiceSheet } from "../ui/confirm.tsx";
import { leavePage } from "./leave.ts";
import { warnUnload } from "./platform";
import { useLayer } from "./use-layer.ts";

export type Unsaved = {
  /** 存起來。存不成（少填、網路斷）請回 false 或丟出錯誤：會留在原地讓他繼續改。 */
  save?: () => Promise<boolean | void> | boolean | void;
  /** 放棄修改（把畫面上的值改回原本的；馬上就要離開時可以不給）。 */
  discard?: () => void;
  /** 儲存按鈕的字；預設「發布」。 */
  saveLabel?: string;
  /** 前面沒有頁面可以退時去哪裡。 */
  up?: string;
};

/** 只負責問，回傳可不可以走了。 */
export async function askUnsaved({ save, discard, saveLabel = "發布" }: Unsaved): Promise<boolean> {
  const pick = await choiceSheet({
    title: "剛剛改的還沒存",
    message: "離開之前要怎麼做？",
    options: [
      ...(save ? [{ key: "save", label: `${saveLabel}後離開`, tone: "primary" as const }] : []),
      { key: "drop", label: "放棄修改", tone: "danger" as const },
    ],
    cancel: "繼續編輯",
  });
  if (pick === "drop") {
    discard?.();
    return true;
  }
  if (pick !== "save" || !save) return false;
  try {
    return (await save()) !== false;
  } catch {
    return false; // 存不成的原因由 save 自己告訴他；留在原地，內容都還在
  }
}

export function useUnsaved(dirty: boolean, how: Unsaved): void {
  const latest = useRef(how);
  useEffect(() => {
    latest.current = how;
  }, [how]);
  const asking = useRef(false);

  const close = useCallback((then?: () => void) => {
    if (asking.current) return;
    asking.current = true;
    void askUnsaved(latest.current)
      .then((ok) => {
        if (ok) (then ?? (() => leavePage(latest.current.up)))();
      })
      .finally(() => void (asking.current = false));
  }, []);
  useLayer(dirty, close, { asks: true });

  useEffect(() => {
    if (!dirty) return;
    warnUnload(true);
    return () => warnUnload(false);
  }, [dirty]);

  // 手機 App：iPhone 左滑、返回鈕走的是換頁程式自己的路，用它提供的攔截。網頁由上面那一層處理。
  const nav = useNavigation();
  usePreventRemove(dirty && !isWeb, ({ data }: { data: { action: unknown } }) => close(() => (nav as unknown as { dispatch: (a: unknown) => void }).dispatch(data.action)));
}

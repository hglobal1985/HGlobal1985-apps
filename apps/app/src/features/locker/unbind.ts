/** 解除 LINE 綁定：之後可以再綁，所以不用打字確認，按了先說清楚會怎樣。 */
import { useCallback } from "react";
import { api, errorText, refresh } from "@kit/data";
import { confirmAsk, flashText } from "@kit/ui";

export function useUnbind(): () => Promise<void> {
  return useCallback(async () => {
    const ok = await confirmAsk("解除 LINE 綁定？", "解除以後，用 LINE 傳的東西不會再存進來；已經存好的檔案不受影響，之後可以再綁定。", "解除綁定");
    if (!ok) return;
    try {
      await api("DELETE", "/line/bind");
      refresh("/locker/me", "/chat/line", "/line/");
      flashText("已解除 LINE 綁定", "good");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  }, []);
}

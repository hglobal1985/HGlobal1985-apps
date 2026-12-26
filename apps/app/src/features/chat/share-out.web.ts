/** 分享到其他 App（網頁版）：手機跳出自己的分享選單；電腦沒有就複製。 */
import { copyText } from "@kit/ui";

export async function shareOut(text: string): Promise<boolean> {
  if (navigator.share && matchMedia("(hover: none)").matches) {
    try {
      await navigator.share({ text });
      return true;
    } catch (e) {
      if ((e as Error).name === "AbortError") return false; // 他自己取消的
    }
  }
  return copyText(text);
}

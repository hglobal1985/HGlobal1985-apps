/** 分享、複製（網頁版）。`await shareLink({ title: "課程名稱", url: "/courses/abc" })`：跳出手機自己的分享選單；電腦沒有就改成複製網址。 */
import { flashText } from "./flash.ts";
import type { IconName } from "./icon-types.ts";
import type { ShareWhat } from "./share.ts";

export type { ShareWhat };
/** 站內路徑 → 整個網址（畫行動條碼、複製用）。 */
export const fullUrl = (url: string): string => new URL(url, window.location.origin).href;
export async function shareLink({ title, url, text }: ShareWhat): Promise<boolean> {
  const full = fullUrl(url);
  if (navigator.share && matchMedia("(hover: none)").matches) {
    try {
      await navigator.share({ title, text: text ?? title, url: full });
      return true;
    } catch (e) {
      if ((e as Error).name === "AbortError") return false; // 他自己取消的
    }
  }
  return copyText(text ? `${text}\n${full}` : full, "已複製網址");
}
export async function copyText(text: string, said = "已複製"): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 舊瀏覽器、LINE 內建瀏覽器：用老方法。
    const box = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    box.style.cssText = "position:fixed;opacity:0;top:0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    if (!ok) {
      flashText("這個瀏覽器不能複製", "bad");
      return false;
    }
  }
  flashText(said);
  return true;
}
/** 剛剛在別的地方複製的文字；瀏覽器不給看是 null（請他自己長按貼上）。 */
export const pasteText = async (): Promise<string | null> => navigator.clipboard?.readText?.().catch(() => null) ?? null;
const APPLE = /Mac|iPad|iPhone|iPod/.test(navigator.userAgent);
export const shareIcon = (): IconName => (APPLE ? "share-outline" : "share-social-outline");

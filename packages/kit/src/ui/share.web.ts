/** 分享、複製（網頁版）。`await shareLink({ title: "課程名稱", url: "/courses/abc" })`：跳出手機自己的分享選單；電腦沒有就改成複製網址。 */
import { choiceSheet } from "./confirm.tsx";
import { flashText } from "./flash.ts";
import type { IconName } from "./icon-types.ts";
import type { ShareWhat } from "./share.ts";

export type { ShareWhat };
/** 站內路徑 → 整個網址（畫行動條碼、複製用）。 */
export const fullUrl = (url: string): string => new URL(url, window.location.origin).href;
/**
 * 跳出手機的分享選單。手機只准在手指剛按下去的那一刻跳：前面等過網路、檔案準備太久就會被擋，這時請他再按一次。
 * 回 true＝交出去了、false＝他自己取消的、null＝這台做不到。
 */
export async function shareNow(what: ShareData, again: { title: string; message?: string; label: string }): Promise<boolean | null> {
  const send = () => navigator.share(what).then(() => "", (e: unknown) => (e as Error).name);
  let no = await send();
  if (no === "NotAllowedError") {
    if (!(await choiceSheet({ title: again.title, message: again.message, options: [{ key: "go", label: again.label, tone: "primary" }], cancel: "不用了" }))) return false;
    no = await send();
  }
  return no === "" ? true : no === "AbortError" ? false : null;
}
export async function shareLink({ title, url, text }: ShareWhat): Promise<boolean> {
  const full = fullUrl(url);
  if ("share" in navigator && matchMedia("(hover: none)").matches) {
    const ok = await shareNow({ title, text: text ?? title, url: full }, { title: "網址準備好了", message: title, label: "分享" });
    if (ok !== null) return ok;
  }
  return copyText(text ? `${text}\n${full}` : full, "已複製網址");
}
export async function copyText(text: string, said = "已複製", again = true): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 舊瀏覽器、LINE 內建瀏覽器：用老方法。
    const box = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    box.style.cssText = "position:fixed;opacity:0;top:0";
    document.body.append(box);
    box.select();
    box.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    box.remove();
    if (!ok) {
      // iPhone 只准在手指剛按下去的那一刻複製：前面等過網路就會被擋，請他再按一次。
      if (again && (await choiceSheet({ title: "準備好了，再按一次就會複製", options: [{ key: "go", label: "複製", tone: "primary" }], cancel: "不用了" }))) return copyText(text, said, false);
      if (!again) flashText("這個瀏覽器不能複製", "bad");
      return false;
    }
  }
  flashText(said);
  return true;
}
/** 剛剛在別的地方複製的文字；瀏覽器不給看是 null（請他自己長按貼上）。 */
export const pasteText = async (): Promise<string | null> => navigator.clipboard?.readText?.().catch(() => null) ?? null;
const APPLE = /Mac|iPad|iPhone|iPod/.test(navigator.userAgent);
/** 分享的圖示：蘋果的手機、平板、電腦用蘋果自己的（方框加箭頭），其他用三個點。全站都用這一支，不可以在畫面裡直接寫圖示名稱。thin＝聊天室選單那種細線的。 */
export const shareIcon = (thin?: "thin"): IconName => (APPLE ? "share-outline" : thin ? "hg-share-dots" : "share-social-outline");

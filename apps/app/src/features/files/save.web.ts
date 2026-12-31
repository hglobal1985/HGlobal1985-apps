/**
 * 下載原始檔。電腦、安卓交給瀏覽器自己的下載（邊抓邊存，幾百 MB 也沒問題）；
 * iPhone／iPad 不可以直接開下載網址（整個 App 會變成系統預覽畫面、回不來），改成先抓好再跳出「儲存檔案」。
 */
import { apiHeaders, apiUrl } from "@kit/data";
import { choiceSheet, flashText } from "@kit/ui";
import type { FileUrl } from "./view.ts";

const isApple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export async function saveUrl(f: FileUrl): Promise<void> {
  const url = apiUrl(f.url);
  if (!isApple()) {
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
    return;
  }
  flashText("正在準備檔案…", "plain");
  const res = await fetch(url, { headers: apiHeaders(), credentials: "include" });
  if (!res.ok) throw new Error("檔案下載不下來，請再試一次");
  const file = new File([await res.blob()], f.name, { type: f.type || "application/octet-stream" });
  // 系統的儲存選單一定要在手指按下去的那一刻打開，所以抓好以後再按一次。
  const pick = await choiceSheet({ title: "檔案準備好了", message: f.name, options: [{ key: "save", label: "儲存檔案", tone: "primary" as const }], cancel: "不用了" });
  if (pick !== "save") return;
  await navigator.share({ files: [file] }).catch(() => undefined);
}
/** 開新視窗看：網址要先問伺服器，所以在按下去的那一刻先開好空白的視窗，瀏覽器才不會擋。 */
export async function openTab(ask: () => Promise<string>): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    const url = new URL(apiUrl(await ask()), window.location.origin).href;
    if (!tab) return void window.open(url, "_blank", "noopener");
    tab.opener = null;
    tab.location.replace(url);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

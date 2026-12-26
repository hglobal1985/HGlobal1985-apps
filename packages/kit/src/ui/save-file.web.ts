/** 把伺服器給的檔案存到手機或電腦（網頁版）。手機跳出分享選單（存到檔案、傳到 LINE），電腦直接下載。 */
import { apiBlob } from "../data/client.ts";
import { errorText } from "../data/errors.ts";
import { flashText } from "./flash.ts";
import { shareNow } from "./share.web.ts";

export const safeName = (name: string, none = "檔案"): string => name.replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 80) || none;
/** iPhone、iPad（iPad 會自稱是 Mac 電腦）。 */
const isApple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
/** 真的交出去；他自己按取消就回 false。 */
export async function handOver(files: File | File[]): Promise<boolean> {
  const list = [files].flat();
  if ((isApple() || matchMedia("(hover: none)").matches) && navigator.canShare?.({ files: list })) {
    const ok = await shareNow({ files: list }, { title: list.length > 1 ? `${list.length} 個檔案準備好了` : "檔案準備好了", message: list[0]?.name, label: list.length > 1 ? "儲存" : "儲存檔案" });
    if (ok !== null) return ok;
  }
  // iPhone 主畫面的 App 直接開下載，整個 App 會變成系統的預覽畫面、回不來。
  if (isApple() && (navigator as { standalone?: boolean }).standalone) return flashText("這裡存不了，請用 Safari 打開網站再下載", "bad"), false;
  for (const file of list) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    // 一次按太多個下載，瀏覽器會漏掉後面的。
    if (list.length > 1) await new Promise((ok) => setTimeout(ok, 250));
  }
  flashText(list.length > 1 ? `已下載 ${list.length} 個檔案` : "已下載");
  return true;
}
/** name 要帶副檔名，例：`saveFile("/orders/review.csv", "報名審核.csv")`。 */
export async function saveFile(path: string, name: string): Promise<boolean> {
  try {
    const blob = await apiBlob(path);
    return await handOver(new File([blob], safeName(name), { type: blob.type }));
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
/** 畫面上自己做好的內容（匯出的網頁、畫好的圖），name 要帶副檔名。 */
export const saveMade = (what: Blob | string, name: string, type = "text/html"): Promise<boolean> => handOver(new File([what], safeName(name), { type: typeof what === "string" ? type : what.type }));

/** 把伺服器給的檔案存到手機或電腦（網頁版）。手機跳出分享選單（存到檔案、傳到 LINE），電腦直接下載。 */
import { apiBlob } from "../data/client.ts";
import { errorText } from "../data/errors.ts";
import { flashText } from "./flash.ts";

export const safeName = (name: string, none = "檔案"): string => name.replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 80) || none;
/** 真的交出去；他自己按取消就回 false。 */
export async function handOver(file: File): Promise<boolean> {
  if (matchMedia("(hover: none)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === "AbortError") return false; // 他自己取消的
    }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  flashText("已下載");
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

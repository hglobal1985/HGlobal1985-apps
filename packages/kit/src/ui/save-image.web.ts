/** 把圖存到手機或電腦（網頁版）。手機跳出分享選單，裡面有「儲存影像」；電腦直接下載。 */
import { apiUrl } from "../data/client.ts";
import { flashText } from "./flash.ts";

const safe = (name: string): string => name.replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 60) || "照片";
export async function saveImage(url: string, name: string): Promise<boolean> {
  try {
    const blob = await (await fetch(apiUrl(url))).blob();
    if (!blob.type.startsWith("image/")) throw new Error("不是圖片");
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const file = new File([blob], `${safe(name)}.${ext}`, { type: blob.type });
    if (matchMedia("(hover: none)").matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if ((e as Error).name === "AbortError") return false; // 他自己取消的
      }
    }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    flashText("已下載");
    return true;
  } catch {
    flashText("這張圖現在拿不到，請再試一次", "bad");
    return false;
  }
}

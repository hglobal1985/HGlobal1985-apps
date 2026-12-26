/** 把圖存到手機或電腦（網頁版）。手機跳出分享選單，裡面有「儲存影像」；電腦直接下載。 */
import { apiUrl } from "../data/client.ts";
import { flashText } from "./flash.ts";
import { handOver, safeName } from "./save-file.web.ts";

export async function saveImage(url: string, name: string): Promise<boolean> {
  try {
    const blob = await (await fetch(apiUrl(url))).blob();
    if (!blob.type.startsWith("image/")) throw new Error("不是圖片");
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    return await handOver(new File([blob], `${safeName(name, "照片")}.${ext}`, { type: blob.type }));
  } catch {
    flashText("這張圖現在拿不到，請再試一次", "bad");
    return false;
  }
}

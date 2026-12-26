/** 把伺服器給的檔案存到手機（手機 App 版）：先下載到暫存，再開系統的分享選單。網頁版是 save-file.web.ts。 */
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { apiHeaders, apiUrl } from "../data/client.ts";
import { errorText } from "../data/errors.ts";
import { flashText } from "./flash.ts";

export const safeName = (name: string, none = "檔案"): string => name.replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 80) || none;
export async function saveFile(path: string, name: string): Promise<boolean> {
  try {
    const to = new File(Paths.cache, safeName(name));
    if (to.exists) to.delete();
    const got = await File.downloadFileAsync(apiUrl(path), to, { headers: apiHeaders() });
    await shareAsync(got.uri);
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
/** 畫面上自己做好的內容（匯出的網頁、畫好的圖），name 要帶副檔名。 */
export async function saveMade(what: Blob | string, name: string, _type?: string): Promise<boolean> {
  try {
    const to = new File(Paths.cache, safeName(name));
    if (to.exists) to.delete();
    to.create();
    to.write(typeof what === "string" ? what : new Uint8Array(await what.arrayBuffer()));
    await shareAsync(to.uri);
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}

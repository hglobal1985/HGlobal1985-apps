/** 圖片和檔案在 R2 裡放哪裡。舊的位置全部不變；鑰匙有亂數，猜不到。 */
import { randomText } from "../../kernel/http.ts";

/** 公開的圖片：誰都可以看（課程卡、EDM、相簿、大頭照…）。 */
export const FOLDERS = ["edm", "cover", "series", "center", "lesson", "brand", "schedule", "album", "listbg", "listcover", "aipick", "clip"] as const;
export type Folder = (typeof FOLDERS)[number];
const PUBLIC = new RegExp(`^(${FOLDERS.join("|")})\\/[\\w-]+\\/[\\w.-]+$`);
export const isPublic = (key: string): boolean => PUBLIC.test(key);
/** 沒人用的時候可以進回收桶的（AI 挑封面的候選格有自己的清法；YouTube 聲音檔 yt-audio/ 永遠不刪，所以不在裡面）。 */
export const canDrop = (key: string): boolean => (isPublic(key) ? !key.startsWith("aipick/") : /^(file|audio|blob|locker|hide)\/[^\s]+$/.test(key));

/** 不公開的人物照：公開圖片的網址不認得這個位置，只有管理照片的人從 /people/:id/photos/:photo/pic 看得到。 */
export const hideKey = (key: string): string => `hide/${key.split("/")[1] ?? "x"}/${Date.now().toString(36)}${randomText(8)}.${key.split(".").at(-1)}`;

/** 新圖片放哪裡：cover/<課程>/<時間＋亂數>.jpg。 */
export const newKey = (folder: Folder, id: string, ext: string): string => `${folder}/${id.replace(/[^\w-]/g, "").slice(0, 60) || "x"}/${Date.now().toString(36)}${randomText(8)}.${ext}`;
export { pubUrl } from "../catalog/cards.ts";

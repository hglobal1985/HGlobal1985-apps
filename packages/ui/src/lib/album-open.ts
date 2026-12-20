import { router } from "expo-router";
import { Platform } from "react-native";
import { saveAlbumPos, setAlbumDirect } from "./album-memory";

/** 第五大分類的名稱（杜杜龍 2026-12-11「相簿」改名「檔案與相簿」：除了照片，也放 Line儲存櫃的影片、連結、檔案）。課程首頁色帶、至尊大卡、頁面標題、上一層名稱都讀這一份。 */
export const ALBUM_ZONE_NAME = "相簿"; // 杜杜龍 2026-12-20 改回「相簿」（Line儲存櫃已從相簿隱藏）

/** 資料夾的網址（杜杜龍 2026-12-11 根目錄改名 /finder；舊的 /album 自動轉過來）（杜杜龍 2026-12-11：每一層都有自己的網址名稱，繼承上一層）：/album/上一層…/這一層；path＝伺服器給的路徑（AlbumFolder.path、類別的 path）。 */
export const albumUrl = (path?: string | null): string => `/finder${path ? `/${path.split("/").map(encodeURIComponent).join("/")}` : ""}`;

/**
 * 相簿資料夾編號（和後端 albumsIndex 同一套）：center:<中心鍵>:<edm|cover>、schedule:<中心鍵>、series:<系列>、course:<課程編號>。
 * 中心鍵＝名稱正規化（同 central.ts 的 centerKey）。
 */
export const albumKey = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export function albumFolderId(kind: "center" | "series" | "course", key: string, scope?: "edm" | "cover"): string {
  return kind === "center" ? `center:${albumKey(key)}:${scope ?? "cover"}` : `${kind}:${key}`;
}
const groupOf = (folder: string) => (folder.startsWith("center:") ? folder.split(":")[2] ?? null : folder.split(":")[0] ?? null);

/**
 * 直接開相簿頁的某個資料夾（統一的相簿縮圖檢視，有上方工具列；杜杜龍 2026-12-09）。
 * 在那個資料夾按上方工具列的返回＝回到原本的頁面（setAlbumDirect）。
 * afterOverlay：剛關掉全螢幕看圖時要傳 true——等全螢幕視窗把多記的那筆瀏覽紀錄退掉之後才換頁，不然新頁面會被那個「上一頁」退掉。
 */
export function openAlbumFolder(folder: string, afterOverlay = false): void {
  const go = () => {
    saveAlbumPos({ group: groupOf(folder), folder, photo: null, mode: "library" });
    setAlbumDirect(folder);
    router.push("/finder");
  };
  if (!afterOverlay || Platform.OS !== "web" || typeof window === "undefined") return go();
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", once);
    setTimeout(go, 0);
  };
  window.addEventListener("popstate", once);
  setTimeout(once, 700);
}

/** 食譜獨立專區的名稱（杜杜龍 2026-12-20：食譜搬出相簿、更名「皇后鍋食譜」）；網址 /recipes。 */
export const RECIPE_ZONE_NAME = "皇后鍋食譜";

/** 從看圖畫面（可能蓋滿全螢幕、多記一筆瀏覽紀錄）前往別頁：先等看圖畫面關好再換頁，免得換頁被它的「退一頁」吃掉（同 openAlbumFolder）。 */
export function goAfterOverlay(href: string, afterOverlay = false): void {
  const go = () => router.push(href as never);
  if (!afterOverlay || Platform.OS !== "web" || typeof window === "undefined") return go();
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", once);
    setTimeout(go, 0);
  };
  window.addEventListener("popstate", once);
  setTimeout(once, 700);
}

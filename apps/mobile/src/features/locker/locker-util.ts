import { Linking, Platform } from "react-native";
import { isLockerAudio, resolveUrl, type LockerItem, type LockerKind } from "@/api/client";
import { albumUrl } from "@/lib/album-open";
import type { IconName } from "@/ui";

/** Line儲存櫃的小工具（杜杜龍 2026-12-11）：容量文字、檔案圖示、分享網址、開啟連結／下載。 */
export function bytesText(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(n >= 10 * 1024 ** 3 ? 0 : 1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(n >= 10 * 1024 ** 2 ? 0 : 1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
export const durationText = (sec: number): string => (sec > 0 ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}` : "");
/** 檔案的永久分享網址（/f/編號：搬資料夾、改名都不會變）。 */
export const itemHref = (id: string) => `/f/${id}`;
/** 檔案的分享網址：會員編號網址 /TW9475831/2026a001（杜杜龍 2026-12-12）；沒有就用 /f/編號。 */
export const itemShareHref = (it: { id: string; shareUrl?: string }) => it.shareUrl ?? itemHref(it.id);
/** 伺服器給的路徑 → 網址：會員編號網址（TW9475831/LINE/資料夾，杜杜龍 2026-12-12）直接接在網域後面；其餘是 /finder/…。 */
export const lockerPathUrl = (path: string, byCode?: boolean) => (byCode ? `/${path.split("/").map(encodeURIComponent).join("/")}` : albumUrl(path));
/** 儲存櫃頁的網址（「不公開、有連結可看」時帶上鑰匙）。 */
export const lockerHref = (owner: string, linkToken?: string, /** 伺服器給的網址路徑（有就用它）。 */ path?: string | null, byCode?: boolean) => `${path ? lockerPathUrl(path, byCode) : `/locker/${encodeURIComponent(owner)}`}${linkToken ? `?k=${encodeURIComponent(linkToken)}` : ""}`;
export const KIND_ICON: Record<LockerKind, IconName> = { image: "image-outline", video: "videocam-outline", link: "link-outline", file: "document-outline" };
export function fileIcon(it: { kind: LockerKind; name: string; mime: string }): IconName {
  if (it.kind !== "file") return KIND_ICON[it.kind];
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(it.name)?.[1] ?? "").toLowerCase();
  if (isLockerAudio(it)) return "musical-notes-outline";
  if (["pdf", "doc", "docx", "txt", "ppt", "pptx", "key", "pages"].includes(ext)) return "document-text-outline";
  if (["xls", "xlsx", "csv", "numbers"].includes(ext)) return "grid-outline";
  if (["zip", "rar", "7z"].includes(ext)) return "file-tray-full-outline";
  return "document-outline";
}
export const dateOnly = (iso: string) => iso.slice(0, 10).replace(/-/g, "/");
export const linkHost = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
/** 開新分頁（連結）或下載（檔案）。 */
export function openExternal(url: string): void {
  const u = resolveUrl(url);
  if (Platform.OS === "web" && typeof window !== "undefined") window.open(u, "_blank", "noopener");
  else void Linking.openURL(u);
}
export const openItemFile = (it: LockerItem) => openExternal(it.kind === "link" ? it.url : (it.downloadUrl ?? it.url));

import { fileBadgeOf, lockerYoutubeId, tagPath, type FileBrand, type FileItem, type FileType, type LockerItem } from "@/api/client";
import type { IconName } from "@/ui";
import { audIcon, type IonName } from "./file-sheets";

/** 檔案總管畫面共用的小工具（杜杜龍 2026-12-19）。 */
export const TYPE_ICON: Record<FileType, IconName> = { video: "videocam-outline", audio: "musical-notes-outline", slide: "easel-outline", doc: "document-text-outline", image: "image-outline", other: "archive-outline" };
const asFile = (it: LockerItem) => it as FileItem;
/** 縮圖右上角的類型小標：副檔名（PDF、KEY、PPTX…）；照片與影片不用標（看縮圖就知道）。 */
// 杜杜龍 2026-12-21：只有檔案類（PDF、KEY、PPTX…）才有小標，YouTube 與連結不標。
export const fileBadge = (it: LockerItem): string | null => (it.kind === "link" || it.kind === "image" || it.kind === "video" ? null : fileBadgeOf(it.name) || null);
export const fileTileIcon = (it: LockerItem): IconName => (it.kind === "link" && !lockerYoutubeId(it) && asFile(it).ftype !== "video" ? "link-outline" : TYPE_ICON[asFile(it).ftype] ?? "document-outline");
/** 左上角圖示：已過期的素材（只有管理員看得到）換成沙漏，其他照「誰看得到」。 */
export const fileLevelIcon = (it: LockerItem): IonName => (asFile(it).expired ? "hourglass-outline" : audIcon(asFile(it).aud ?? "members"));
export const sizeOf = (b: number): string => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : b > 0 ? `${b} B` : "");
export const filesHref = (brand?: string | null) => (brand ? `/files?brand=${encodeURIComponent(brand)}` : "/files");
/** 品牌／分類頁的網址（杜杜龍 2026-12-21）：有短網址用 /tag/短網址，沒有用 /tag/永久編號；舊資料沒編號才用 /files?brand=。 */
export const brandHref = (b: Pick<FileBrand, "id" | "no" | "slug">) => tagPath(b) ?? filesHref(b.id);

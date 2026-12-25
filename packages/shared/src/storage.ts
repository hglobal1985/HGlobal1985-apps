/** 儲存空間：檔案分哪幾類、怎麼看長大的速度。伺服器（domains/ops/storage.ts）和後台「儲存空間」共用。 */
import { KEEP } from "./backup.ts";
import { fileMonthUsd } from "./cost.ts";
import { dayDiff } from "./time.ts";

/** color＝kit/theme 的 tint；hint＝點進去看到的說明，要讓人知道刪不刪得掉。 */
export const FILE_ROLES = {
  voice: { label: "YouTube 的聲音", color: "red", hint: "做逐字稿用的。永遠留著，以後要重做逐字稿就不用再下載一次。" },
  cloud: { label: "雲端檔案", color: "teal", hint: "會員從 LINE 或 App 放進來的照片、影片和檔案。每個人能放多少，在「雲端檔案」的容量設定。" },
  material: { label: "教材檔案", color: "green", hint: "放在課程裡的簡報、PDF、圖片。同一個檔案放在好幾堂課，只算一次。" },
  sound: { label: "錄音", color: "purple", hint: "放在課程裡、直接播的聲音檔。" },
  pic: { label: "封面和照片", color: "orange", hint: "課程封面、海報、中心照片、相簿、食譜、人物照、課表。" },
  clip: { label: "開場短影音和音樂", color: "blue", hint: "系列和品牌打開時播的短片，還有背景音樂。" },
  small: { label: "縮圖", color: "gray", hint: "系統自動做的小圖，打開網頁才會快。刪掉也會自己再做。" },
  backup: { label: "備份", color: "gray", hint: `每天備份一次：每天的留 ${KEEP.days} 天、每週的留 ${KEEP.weeks} 份、每月的留 ${KEEP.months} 份，舊的自動刪掉。` },
  fresh: { label: "剛上傳、還沒用到", color: "gray", hint: "傳了還沒按儲存的，七天後會自己收走。" },
  trash: { label: "回收桶", color: "gray", hint: "換掉、刪掉的檔案。留 30 天，之後自動真的刪掉，不用你處理。" },
  none: { label: "沒有人在用", color: "gray", hint: "不在任何課程、相簿或雲端檔案裡的檔案。" },
} as const satisfies Record<string, { label: string; color: "green" | "red" | "blue" | "purple" | "orange" | "teal" | "gray"; hint: string }>;
export type FileRole = keyof typeof FILE_ROLES;
export const isRole = (v: unknown): v is FileRole => typeof v === "string" && Object.hasOwn(FILE_ROLES, v);

/** 看副檔名分：照片、影片、聲音，其他都算檔案。 */
export type FileType = "photo" | "video" | "sound" | "file";
export const TYPE_LABEL: Record<FileType, string> = { photo: "照片", video: "影片", sound: "聲音", file: "檔案" };
export function typeOfFile(key: string, mime = ""): FileType {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(key)?.[1]?.toLowerCase() ?? "";
  if (/^(jpe?g|png|webp|avif|gif|heic|heif|svg)$/.test(ext) || mime.startsWith("image/")) return "photo";
  if (/^(mp4|mov|m4v|webm|mkv|3gp)$/.test(ext) || mime.startsWith("video/")) return "video";
  if (/^(mp3|m4a|wav|aac|ogg|oga|opus|flac|amr|weba)$/.test(ext) || mime.startsWith("audio/")) return "sound";
  return "file";
}

/** 一類檔案：多大、幾個，裡面照片、影片各多少。 */
export type RoleSize = { key: FileRole; bytes: number; files: number; types: { type: FileType; bytes: number }[] };
/** 誰的檔案：path＝點了去哪裡。 */
export type OwnerSize = { key: string; name: string; path: string | null; bytes: number; files: number };
export type BigFile = { role: FileRole; name: string; sub: string; bytes: number; path: string | null };
export type DaySize = { day: string; bytes: number };
export type StoragePage = {
  /** 什麼時候數的；null＝還沒數過。 */
  at: string | null;
  /** 現在正在數。 */
  busy: boolean;
  bytes: number;
  files: number;
  roles: RoleSize[];
  owners: OwnerSize[];
  big: BigFile[];
  /** 每天的總共多大，舊的在前面。 */
  days: DaySize[];
};

const GB = 1024 ** 3;
/** 現在這麼多，一個月多少美元（前 10 GB 免費）。 */
export const monthUsd = (bytes: number, now?: number): number => fileMonthUsd(bytes / GB, now);
/** 最近長大多少：和最接近 30 天前的那一次比；不到一個星期的紀錄看不出快慢，先不說。 */
export function grewOf(days: readonly DaySize[]): { days: number; bytes: number } | null {
  const last = days.at(-1);
  if (!last) return null;
  const old = days.find((d) => dayDiff(d.day, last.day) <= 30);
  const n = old ? dayDiff(old.day, last.day) : 0;
  return old && n >= 7 ? { days: n, bytes: last.bytes - old.bytes } : null;
}
/** 照最近的速度，一年後多大；變小或沒什麼變就不猜。 */
export function yearLater(bytes: number, grew: { days: number; bytes: number } | null): number | null {
  if (!grew || grew.bytes < 50 * 1024 ** 2) return null;
  return bytes + (grew.bytes / grew.days) * 365;
}

/** 圖片和短影片存多細：三種現成的選擇、存出來大約多大。後台「圖片畫質」和伺服器（domains/admin/pictures.ts）共用。 */
import { sizeText } from "./text.ts";

/** 課程用的圖和短影片，和寰宇繳作業共用同一份（Cloudflare KV 的 upload；欄位要和 packages/server-shared/src/upload-settings.ts 一樣）。 */
export type UploadRules = {
  imageMaxSide: number; imageQuality: number; centerMaxSide: number; centerQuality: number; edmMaxSide: number; edmQuality: number;
  videoMaxHeight: 480 | 720 | 1080; videoKbps: number; videoFps: number; storeFormat: "jpeg" | "webp" | "avif";
};
export type CloudPhoto = { format: "avif" | "webp" | "jpeg"; quality: number; maxSide: number };
export type PictureRules = { course: UploadRules; cloud: CloudPhoto };
/** ver＝打開時的樣子（課程那一份在 KV，沒有版本號，用內容當版本）。 */
export type PicturesPage = { value: PictureRules; ver: string };

export type Level = "small" | "good" | "best";
export const LEVEL_LABEL: Record<Level, string> = { small: "省空間", good: "剛剛好", best: "最清楚" };
type Side = "imageMaxSide" | "centerMaxSide" | "edmMaxSide";
type Quality = "imageQuality" | "centerQuality" | "edmQuality";
export type PicPart = { key: string; title: string; hint: string; side: Side; quality: Quality; min: number; /** [長邊幾點, 畫質 %] */ levels: Record<Level, [number, number]> };
export const PIC_PARTS: readonly PicPart[] = [
  { key: "image", title: "課程封面、教材的圖", hint: "清單和卡片上的小圖都從這一張縮出來。", side: "imageMaxSide", quality: "imageQuality", min: 400, levels: { small: [900, 80], good: [1024, 88], best: [1600, 90] } },
  { key: "edm", title: "活動海報", hint: "海報上常有小字，太省會看不清楚。", side: "edmMaxSide", quality: "edmQuality", min: 800, levels: { small: [1600, 82], good: [2048, 90], best: [3000, 92] } },
  { key: "center", title: "中心首頁的大圖", hint: "電腦上會放得很大。", side: "centerMaxSide", quality: "centerQuality", min: 800, levels: { small: [1600, 85], good: [2048, 95], best: [3000, 95] } },
];
export const CLOUD_LEVELS: Record<Level, [number, number]> = { small: [2560, 50], good: [4096, 60], best: [8192, 80] };
export const FORMATS: Record<CloudPhoto["format"], { label: string; good: string; bad: string }> = {
  avif: { label: "AVIF", good: "看起來一樣清楚，檔案最小", bad: "iPhone 系統 16 以前的打不開原圖，只看得到小圖" },
  webp: { label: "WebP", good: "檔案小，比較多機器打得開", bad: "比 AVIF 大一點" },
  jpeg: { label: "JPEG", good: "每一台機器都打得開", bad: "檔案大兩到四倍" },
};
export const VIDEO_LEVELS: Record<Level, Pick<UploadRules, "videoMaxHeight" | "videoKbps" | "videoFps">> = {
  small: { videoMaxHeight: 480, videoKbps: 1200, videoFps: 30 },
  good: { videoMaxHeight: 720, videoKbps: 2500, videoFps: 30 },
  best: { videoMaxHeight: 1080, videoKbps: 5000, videoFps: 30 },
};

const LEVELS = ["small", "good", "best"] as const;
const same = (a: readonly number[], b: readonly number[]): boolean => a.every((x, i) => x === b[i]);
/** 現在是哪一種；自己調過數字的回 null。 */
export const levelOf = (levels: Record<Level, readonly number[]>, now: readonly number[]): Level | null => LEVELS.find((l) => same(levels[l], now)) ?? null;
export const videoLevel = (v: UploadRules): Level | null => LEVELS.find((l) => Object.entries(VIDEO_LEVELS[l]).every(([k, n]) => v[k as "videoKbps"] === n)) ?? null;

/** 一張一般的照片（3：4）存出來大約多大：實際大小看內容，天空小、樹葉大。 */
export function photoBytes(format: CloudPhoto["format"], side: number, quality: number): number {
  const q = quality / 100;
  const bits = format === "avif" ? 0.1 + 1.3 * q ** 3 : format === "webp" ? 0.2 + 1.6 * q ** 4 : 0.35 + 2.6 * q ** 5;
  return (side * side * 0.75 * bits) / 8;
}
export const photoSay = (format: CloudPhoto["format"], side: number, quality: number): string => `長邊 ${side} 點、畫質 ${quality}%，一張大約 ${sizeText(photoBytes(format, side, quality))}`;
export const videoSay = (v: Pick<UploadRules, "videoMaxHeight" | "videoKbps" | "videoFps">): string => `高 ${v.videoMaxHeight} 點、每秒 ${v.videoFps} 格，一分鐘大約 ${sizeText((v.videoKbps * 1000 * 60) / 8)}`;

/** 改了什麼（操作紀錄用）：「活動海報：最清楚；雲端檔案的照片：畫質 70%…」。 */
export function picturesText(a: PictureRules, b: PictureRules): string {
  const out: string[] = [];
  const say = (title: string, level: Level | null, text: string) => out.push(`${title}：${level ? LEVEL_LABEL[level] : text}`);
  for (const p of PIC_PARTS) {
    const now = [b.course[p.side], b.course[p.quality]] as const;
    if (!same([a.course[p.side], a.course[p.quality]], now)) say(p.title, levelOf(p.levels, now), `長邊 ${now[0]}、畫質 ${now[1]}%`);
  }
  if (JSON.stringify(a.cloud) !== JSON.stringify(b.cloud)) say("雲端檔案的照片", b.cloud.format === "avif" ? levelOf(CLOUD_LEVELS, [b.cloud.maxSide, b.cloud.quality]) : null, `${FORMATS[b.cloud.format].label}、長邊 ${b.cloud.maxSide}、畫質 ${b.cloud.quality}%`);
  if ((["videoMaxHeight", "videoKbps", "videoFps"] as const).some((k) => a.course[k] !== b.course[k])) say("短影片", videoLevel(b.course), videoSay(b.course));
  return out.join("；");
}

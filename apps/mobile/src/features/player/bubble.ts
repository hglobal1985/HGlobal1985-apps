import type { Lesson } from "@/api/client";
import type { Track } from "./engine.types";

/**
 * 迷你播放器「小圓圖」（縮成圓形的超迷你播放器）要顯示什麼（杜杜龍 2026-12-11，唯一一份判斷）：
 * ① 分享者大頭照：輪播。一位分享者＝他全部的照片；多位分享者＝所有分享者的全部照片（依教材裡的名單順序）。
 * ② 都沒有大頭照：教材的封面圖（自己上傳的封面；不含自動截圖與課程 EDM）。
 * ③ 都沒有：影片＝影片本身正在播放的畫面；純音檔沒有畫面＝原本的圖片（音檔專輯封面／課程 EDM／App 圖示）。
 * 設定頁「迷你播放器小圓圖規則」（只能看）直接顯示 BUBBLE_RULES，改這裡兩邊一起變。
 */
export type BubbleShow = { kind: "faces"; uris: string[] } | { kind: "cover"; uri: string } | { kind: "live" } | { kind: "art" };

export function bubbleShow(t: Pick<Track, "faces" | "cover" | "mode"> | null | undefined): BubbleShow {
  if (t?.faces?.length) return { kind: "faces", uris: t.faces };
  if (t?.cover) return { kind: "cover", uri: t.cover };
  return t && t.mode !== "audio" ? { kind: "live" } : { kind: "art" };
}

/** 教材的分享者大頭照清單（後端：多位分享者＝sharerAllFaces，一位＝sharerFaceUrls）。 */
export function bubbleFaces(l: Pick<Lesson, "sharerFace" | "sharerFaceUrls" | "sharerAllFaces">): string[] | undefined {
  const list = l.sharerAllFaces?.length ? l.sharerAllFaces : l.sharerFaceUrls?.length ? l.sharerFaceUrls : l.sharerFace ? [l.sharerFace] : [];
  return list.length ? list : undefined;
}

/** 設定頁顯示的判斷說明（只能看，不能改）。 */
export const BUBBLE_RULES: { title: string; body: string }[] = [
  { title: "第一順位：分享者大頭照（輪播）", body: "教材只有一位分享者：輪播他全部的大頭照。教材有多位分享者：依教材裡分享者名單的順序，輪播所有分享者的全部大頭照。大頭照來源和「人物」頁相同（人物照；沒有人物照但已綁定會員的，用會員頭像）。換照片的秒數依「APP 數值設定 › 人物封面照」。" },
  { title: "第二順位：教材的封面圖", body: "所有分享者都沒有大頭照時，顯示這個教材自己上傳的封面圖（不含系統自動截的影片畫面，也不含課程的 EDM）。" },
  { title: "第三順位：影片本身播放中的畫面", body: "以上都沒有時，影片教材的小圓圖直接顯示影片正在播放的畫面。純音檔沒有畫面，改顯示音檔的專輯封面、課程 EDM 或 App 圖示。" },
  { title: "共同規則", body: "播放中小圓圖會慢慢旋轉，暫停就停住並顯示播放鍵；播放中換了大頭照或封面，小圓圖馬上跟著換。這個判斷寫在程式裡，這一頁只能查看，不能修改。" },
];

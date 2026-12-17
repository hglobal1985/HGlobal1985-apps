import { useSyncExternalStore } from "react";

/**
 * 教材檔案的站內檢視（杜杜龍 2026-12-18）：點教材／附件的檔案（PPT、PDF、Word、Excel）不再直接下載，
 * 改成在 App 裡用 Line儲存櫃同一套檢視模組打開；右上角另有「下載」鈕拿原始檔。
 * 這裡只記「現在開著哪一個檔」；畫面在 host（掛在 App 最外層，全站只有一個）。
 */
export type ViewFile = { /** dl://附件編號 */ att: string; /** 3 小時內可重複讀的檢視連結 */ url: string; name: string };
let cur: ViewFile | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const openViewFile = (f: ViewFile) => ((cur = f), emit());
export const closeViewFile = () => ((cur = null), emit());
export const useViewFile = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => cur, () => null);

/** 站內看得懂的格式。 */
export const canViewFile = (name: string) => /\.(pdf|ai|docx|pptx|xlsx)$/i.test(name);
/**
 * iPhone／iPad：直接下載會把整個 App 畫面換成系統的檔案預覽、沒有返回鍵（杜杜龍 2026-12-18 回報只能強制關掉 App），
 * 所以所有檔案一律先開站內檢視視窗，下載改成「先抓進來再交給系統的儲存／分享選單」。
 */
export const isAppleTouch = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

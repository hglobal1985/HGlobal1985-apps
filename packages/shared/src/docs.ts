/**
 * 檔案的預覽：文件第一頁當封面、每一頁的字、插圖上的字。教材的附件、檔案庫、雲端檔案用同一份，
 * 鑰匙是檔案內容的指紋，同一份檔案全站只做一次。
 */
import type { FileKind } from "./links.ts";

/** 站內顯示簡報、Word 的程式（apps/app/public/office/office-<號碼>.min.mjs）：看檔案和畫封面用同一版，換新版兩邊一起換。 */
export const OFFICE_VER = 6;

/** 有字可以讀的檔案種類。 */
export const DOC_KINDS: readonly FileKind[] = ["pdf", "word", "ppt", "excel", "text"];
export const hasPages = (kind: string): boolean => (DOC_KINDS as readonly string[]).includes(kind);

/** 一頁：頁面上的字、插圖上讀出來的字。 */
export type DocPage = { n: number; text: string; pics: string[] };
export type DocText = {
  /** none＝這種檔案沒有字可以讀；off＝轉檔主機關著，打開以後才會讀。 */
  state: "none" | "queued" | "off" | "done" | "failed";
  /** 一共幾頁。 */
  total: number;
  /** 還有幾張插圖排隊等 AI 讀。 */
  left: number;
  /** 沒讀成的原因。 */
  note: string;
  pages: DocPage[];
};
/** 一頁變成一段文字：插圖上的字接在後面。 */
export const pageText = (p: DocPage): string => [p.text.trim(), ...p.pics.map((x) => x.trim())].filter(Boolean).join("\n");
export const docFile = (pages: readonly DocPage[]): string => pages.map((p) => `【第 ${p.n} 頁】\n${pageText(p)}`).join("\n\n");

/** 後台「文件封面和文字」。 */
export type DocBoard = {
  cover: DocCount;
  text: DocCount;
  /** 插圖上的字。 */
  pics: DocCount;
  /** 做了兩次都沒成的。 */
  bad: DocBad[];
  /** 要等開關打開的：幾份、為什麼；做得了的都做好了，只剩這些＝only。 */
  held: { n: number; why: string; only: boolean };
};
export type DocCount = { done: number; queued: number; failed: number };
export type DocBad = { hash: string; name: string; what: ("cover" | "text")[]; why: string; path: string };
/** 搜尋找到的：哪一份文件的第幾頁寫到。 */
export type DocHit = { lesson: string; file: string; page: number; text: string };

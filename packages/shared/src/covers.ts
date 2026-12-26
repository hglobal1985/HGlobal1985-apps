/** 封面庫、沒有人在用的檔案、回收桶（後台）。前後端共用的格式。 */
import { type FileType, typeOfFile } from "./storage.ts";

export const COVER_KINDS = { series: "系列", course: "課程", list: "清單", lesson: "教材", person: "人物照" } as const;
export type CoverKind = keyof typeof COVER_KINDS;
export const isCoverKind = (v: unknown): v is CoverKind => typeof v === "string" && Object.hasOwn(COVER_KINDS, v);
/** 一張正在用的封面。whole＝沒有裁切的整張（海報、人物照原圖）；path＝用在哪一頁。 */
export type CoverItem = { id: string; title: string; sub: string; pic: string; whole: string | null; path: string | null };
export type CoverPage = { /** 現在給的是哪一種。 */ kind: CoverKind; items: CoverItem[]; next: string | null; /** 每一種有幾張（有打字找的時候，是找到幾張）。 */ counts: Record<CoverKind, number> };

/** 沒有人在用的：pic＝照片、封面，file＝其他檔案（影片、聲音、文件）。 */
export type LooseKind = "pic" | "file";
export type LooseItem = { key: string; /** 本來是做什麼的：課程封面、海報、教材檔案…。 */ name: string; type: FileType; /** 照片才有。 */ pic: string | null; bytes: number; at: string; /** 在回收桶裡：哪一天真的刪掉。 */ until?: string };
export type LooseSum = { n: number; bytes: number };
export type LoosePage = {
  items: LooseItem[];
  next: string | null;
  sums: Record<LooseKind | "trash", LooseSum>;
  /** 什麼時候數的；null＝還沒數過。 */
  at: string | null;
};
/** 舊照片重新壓縮：還有幾張、多大；on＝正在做；saved＝已經省了多少。 */
export type ShrinkBoard = { left: number; bytes: number; on: boolean; done: number; saved: number; fail: number };
/** 一次最多動幾個；全部清掉就分好幾次做，做到 left 是 0。 */
export const LOOSE_BATCH = 100;
export type LooseDone = { done: number; /** 還剩幾個。 */ left: number; /** 這次又發現有人在用、所以沒動的。 */ kept: number };

const PLACES: Record<string, string> = {
  edm: "海報", cover: "課程封面", series: "系列封面", center: "中心照片", lesson: "教材封面", brand: "品牌圖片", schedule: "課表", album: "相簿照片",
  listbg: "清單底圖", listcover: "清單封面", clip: "開場短影音", file: "教材檔案", audio: "錄音", locker: "雲端檔案",
};
/** 檔案放在哪裡 → 本來是做什麼的。 */
export const placeOf = (key: string): string => PLACES[key.split("/")[0]!] ?? { photo: "照片", video: "影片", sound: "聲音檔", file: "檔案" }[typeOfFile(key)];

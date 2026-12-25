/**
 * 「我的空間」（杜杜龍 2026-12-20 檔案儲存統一第四、五、六項）：空間總覽、重複檔案、很久沒人打開、回收桶；超級管理員另外看搬家與圖片整理進度。
 * 統一搜尋不另開網址：畫面同時呼叫三個原本就照權限過濾的搜尋（雲頻道 /locker/search、檔案下載 /files/list、相簿 /albums/search）。
 */
import type { LockerKind } from "./locker.ts";

/** 很久沒人打開：建立超過這麼多天、一次都沒有被打開過。 */
export const STORAGE_STALE_DAYS = 90;
/** 回收桶保留天數（雲頻道、檔案下載、圖片同一套）。 */
export const STORAGE_TRASH_DAYS = 30;

export type StorageItemBrief = { id: string; name: string; kind: LockerKind; bytes: number; createdAt: string; folderId: string };
export type StorageDupGroup = { bytes: number; items: StorageItemBrief[] };
export type StorageOverview = {
  ownerSub: string;
  /** 已用（位元組）。 */
  used: number;
  /** 上限（位元組；0＝不限）。 */
  quota: number;
  /** 會員中心這次沒有回答：上限暫時查不到。 */
  quotaUnsure?: true;
  byKind: { kind: LockerKind; count: number; bytes: number }[];
  /** 自己櫃裡內容一模一樣的檔案（同一份內容傳了好幾次）。只算一份以外多出來的空間＝dupBytes。 */
  dups: StorageDupGroup[];
  dupBytes: number;
  /** 建立超過 90 天、一次都沒被打開過的（最大的在前，最多 30 個）。 */
  stale: StorageItemBrief[];
  staleBytes: number;
  trash: { count: number; bytes: number };
  /** 只有超級管理員有：背景整理進度。 */
  admin?: StorageAdminStatus;
};
export type StorageAdminStatus = {
  /** 雲頻道舊檔搬進底層檔案庫：還沒搬的幾個、多大；搬好的幾個。 */
  lockerMigrate: { left: number; bytes: number; done: number };
  /** 封面、EDM、相簿、課表同內容只存一份。 */
  images: { trash: number; trashBytes: number; merged: number; savedBytes: number; lastRun: string | null };
};
export type ImageTrashItem = { key: string; url: string; bytes: number; reason: string; deletedAt: string; purgeAt: string; inUse: boolean };

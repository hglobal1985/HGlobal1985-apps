/**
 * 在 App 裡面看檔案（圖片、PDF、簡報、Word、Excel），不跳去手機自己的預覽畫面（那裡回不來）。
 *   viewFile({ id, name, type, size, ask: () => 拿三小時有效的網址, save: () => 拿下載用的網址 });
 * 全站只有一個檢視畫面，掛在 App 最外層（viewer.web.tsx），用到才下載。
 */
import type { DownloadGate } from "@shared/gate-download.ts";
import { createStore } from "@kit/store";
import { needNow } from "@/shell/slots.ts";

export type FileUrl = { url: string; name: string; type: string; size: number };
export type ViewFile = { /** 檔案編號：看過一次就存一份在手機裡，沒有網路時也打得開。 */ id?: string; name: string; /** 檔案種類（@shared/links.ts）。 */ type: string; size: number; ask: () => Promise<FileUrl>; /** 沒有給就沒有「下載」鈕。 */ save?: () => Promise<FileUrl>; /** 他不能下載的原因：鈕照樣在，按了說明。 */ gate?: DownloadGate | undefined };
export const viewing = createStore<ViewFile | null>(null);
export function viewFile(f: ViewFile): void {
  viewing.set(f);
  needNow("viewer");
}

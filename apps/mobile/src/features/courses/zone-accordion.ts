import { useSyncExternalStore } from "react";

/**
 * 寰宇大學（超派模式「所有系列」）各專區標題的展開狀態（杜杜龍 2026-12-05：同時只能展開一個，展開某個其他自動收起，避免頁面拉太長）。
 * 唯一來源：課程首頁的專區（我的成功之路、寰宇課程活動、寰宇教育中心、安麗官方資源、安麗品牌館…）一律用這個 hook，不要各自另記展開狀態。
 * 只放記憶體；杜杜龍 2026-12-06：每一次進入課程頁，各專區標題一律是收合狀態（`collapseZones()`，課程首頁每次取得焦點時呼叫；從清單頁返回要定位到某張卡時除外）。
 * 搜尋或篩選時專區一律展開顯示結果，那是 courses-view.tsx 的 narrowing 處理，不改這裡記住的狀態。
 */
let openKey: string | null = null;
const subs = new Set<() => void>();
const set = (k: string | null) => {
  openKey = k;
  for (const f of subs) f();
};
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** 目前展開的專區（null＝全部收起）。 */
export function useOpenZone(): string | null {
  return useSyncExternalStore(subscribe, () => openKey, () => openKey);
}
/** 點專區標題：展開它（其他自動收起）；已經展開就收起。 */
export function toggleZone(key: string): void {
  set(openKey === key ? null : key);
}
/** 一定展開這個專區（例如從清單頁返回要定位到裡面的某張卡）。 */
export function openZone(key: string): void {
  if (openKey !== key) set(key);
}
/** 全部收起（每次進入課程頁時呼叫）。 */
export function collapseZones(): void {
  if (openKey !== null) set(null);
}

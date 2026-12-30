/** 縮圖或列表、縮圖多大：每一種頁面各記各的，下次打開還是一樣（杜杜龍 2026-12-30：每個人記自己上次選的）。 */
import { useState } from "react";
import { kv } from "@kit/store";

function useKept<T extends string>(key: string, first: T): [T, (v: T) => void] {
  const [now, set] = useState<T>(() => (kv.get(key) as T | null) ?? first);
  return [
    now,
    (v) => {
      set(v);
      kv.set(key, v);
    },
  ];
}
export type Look = "grid" | "rows";
export const useLook = <T extends string = Look>(where: string, first: T): [T, (v: T) => void] => useKept<T>(`look:${where}`, first);

/** 縮圖一列幾張：平常大約 190 點一張；放大、縮小就是少排一張、多排一張。寬度變了（轉向、換裝置）照樣算得出來。 */
export function gridOf(room: number, zoom: number, min: number): { per: number; bigger: boolean; smaller: boolean } {
  const base = Math.max(2, Math.floor(room / min));
  const most = base + 2;
  const per = Math.max(1, Math.min(most, base - zoom));
  return { per, bigger: per > 1, smaller: per < most };
}
export function useZoom(where: string, room: number, min: number) {
  const [zoom, keep] = useKept<string>(`zoom:${where}`, "0");
  const g = gridOf(room, Number(zoom) || 0, min);
  /** 1＝放大、-1＝縮小：從畫面上現在的大小算起，換過裝置也不會按了沒反應。 */
  const step = (by: 1 | -1) => (by > 0 ? g.bigger : g.smaller) && keep(String(Math.max(2, Math.floor(room / min)) - g.per + by));
  return { ...g, step };
}
/** 列表一列幾欄：手機也至少兩欄（杜杜龍 2026-12-30）。 */
export const rowColumns = (room: number): number => Math.max(2, Math.min(4, Math.floor(room / 300)));

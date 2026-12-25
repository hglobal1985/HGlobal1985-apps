/** 畫面最下面固定的那一條（分頁列、管理中心的選單）現在佔多高，包含手機底部的橫條。外框設定；復原列、浮在下面的東西靠它才不會被蓋住。 */
import { useEffect } from "react";
import { createStore } from "../store/store.ts";

const floor = createStore<readonly { id: symbol; h: number }[]>([]);
export const useFloor = (): number => floor.use((l) => l.at(-1)?.h ?? 0);
/** 外框用：這一條出現時登記高度，離開就還原成外面那一條的。 */
export function useSetFloor(h: number, on = true): void {
  useEffect(() => {
    if (!on) return;
    const id = Symbol();
    floor.set((l) => [...l, { id, h }]);
    return () => floor.set((l) => l.filter((x) => x.id !== id));
  }, [h, on]);
}

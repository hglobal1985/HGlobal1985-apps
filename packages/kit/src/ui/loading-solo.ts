/** 全站同一時間只播一個讀取動畫（杜杜龍 2026-12-09）：好幾個一起在讀，只有最後出現的那一個會動；大樹苗在播時小瓢蟲不出現。 */
import { useEffect, useState } from "react";
import { createStore } from "../store/store.ts";

type Kind = "sapling" | "ladybug";
const live = createStore<{ id: number; kind: Kind }[]>([]);
let seq = 0;

export function useLoadingSolo(kind: Kind): boolean {
  const [id] = useState(() => ++seq);
  useEffect(() => {
    live.set((l) => [...l, { id, kind }]);
    return () => live.set((l) => l.filter((x) => x.id !== id));
  }, [id, kind]);
  return live.use((l) => {
    const saplings = l.filter((x) => x.kind === "sapling");
    const line = saplings.length ? saplings : l;
    return line[line.length - 1]?.id === id;
  });
}

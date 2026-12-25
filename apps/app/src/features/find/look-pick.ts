/** 縮圖或列表：每一種頁面各記各的，下次打開還是一樣。 */
import { useState } from "react";
import { kv } from "@kit/store";

export type Look = "grid" | "rows";
export function useLook(where: string, first: Look = "grid"): [Look, (v: Look) => void] {
  const key = `look:${where}`;
  const [look, set] = useState<Look>(() => (kv.get(key) as Look | null) ?? first);
  return [
    look,
    (v) => {
      set(v);
      kv.set(key, v);
    },
  ];
}

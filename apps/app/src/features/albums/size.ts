/** 照片牆一列幾張，記在這台裝置（杜杜龍 2027-01-01）：相簿和 EDM 各記各的、不連動；同一種在全站每一個中心、完整的相簿都一樣，下次進來也一樣。 */
import { createStore, kv } from "@kit/store";

export type WallSize = "album" | "edm";
/** 預設一張至少多寬，決定一列幾張。 */
export const CELL: Record<WallSize, number> = { album: 118, edm: 158 };
const KEY = (k: WallSize): string => `album:size:${k}`;
/** 以前兩種記在一起的那一格：第一次先照它。 */
const OLD = "album:size";
const first = (k: WallSize): number => Number(kv.get(KEY(k)) ?? kv.get(OLD)) || 0;
/** 比預設多幾張（正）、少幾張（負）。 */
const steps = createStore<Record<WallSize, number>>({ album: first("album"), edm: first("edm") });
export const useSteps = (k: WallSize): number => steps.use((x) => x[k]);
export function setSteps(k: WallSize, n: number): void {
  kv.set(KEY(k), String(n));
  steps.set((old) => ({ ...old, [k]: n }));
}

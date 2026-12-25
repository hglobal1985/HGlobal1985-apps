import type { HostInstance } from "react-native";

export type DragBox = HostInstance | null;
export type DragHow = {
  /** 拿起來的那一列外面的陰影（金色的框）。 */
  lifted: string;
  /** 這一列能不能拿起來。 */
  can: (slot: string) => boolean;
  /** 可不可以放在這一列的前面（null＝最後）。 */
  fits: (slot: string, before: string | null) => boolean;
  drop: (slot: string, before: string | null) => void;
  /** 放不下去的原因要告訴他。 */
  refuse?: (slot: string, before: string | null) => void;
  /** 鍵盤的上下鍵。 */
  step: (slot: string, by: -1 | 1) => void;
};

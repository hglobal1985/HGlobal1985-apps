/** 兩指放大、拖著看、左右滑換張（手機 App 版先只有原樣）。網頁版是 zoom-box.web.tsx。 */
import type { ReactNode } from "react";
import { Pressable } from "react-native";

export type ZoomBoxProps = {
  children: ReactNode;
  /** 左右滑：-1 上一張、1 下一張。 */
  onSwipe?: (by: number) => void;
  /** 往下甩。 */
  onDown?: () => void;
  /** 點一下（點兩下是放大，不算）。 */
  onTap?: () => void;
  /** 按住不動（電腦是按右鍵）：打開功能表。 */
  onHold?: () => void;
  /** 剛換到這一張：從哪一邊滑進來（1 從右邊、-1 從左邊、0 不用動）。 */
  enter?: number;
};
export function ZoomBox({ children, onTap, onHold }: ZoomBoxProps) {
  return (
    <Pressable onPress={onTap} onLongPress={onHold} style={{ flex: 1 }}>
      {children}
    </Pressable>
  );
}

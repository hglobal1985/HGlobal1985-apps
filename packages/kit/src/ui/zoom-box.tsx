/** 兩指放大、拖著看、左右滑換張（手機 App 版先只有原樣）。網頁版是 zoom-box.web.tsx。 */
import type { ReactNode } from "react";
import { View } from "react-native";

export type ZoomBoxProps = { children: ReactNode; /** 左右滑：-1 上一張、1 下一張。 */ onSwipe?: (by: number) => void; /** 往下甩。 */ onDown?: () => void };
export function ZoomBox({ children }: ZoomBoxProps) {
  return <View style={{ flex: 1 }}>{children}</View>;
}

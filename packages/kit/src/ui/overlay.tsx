/**
 * 蓋在整個畫面上面的一層（手機 App 版）。面板、選單、放大看圖、提醒都放在它裡面。
 * 只負責「蓋上去」；按返回要關掉的，自己再呼叫 useLayer。一般畫面請直接用 BottomSheet。
 */
import { Modal, View } from "react-native";
import { layers } from "../layers/platform";
import type { OverlayProps } from "./overlay-types.ts";

export function Overlay({ children, label, through }: OverlayProps) {
  if (through) return <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "none" }}>{children}</View>;
  return (
    <Modal transparent statusBarTranslucent animationType="none" onRequestClose={() => layers.top()?.close()}>
      <View style={{ flex: 1 }} aria-label={label} aria-modal>
        {children}
      </View>
    </Modal>
  );
}

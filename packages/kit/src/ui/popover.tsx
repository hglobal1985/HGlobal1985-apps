/** 從某個按鈕旁邊跳出來的小框（下拉、⋯ 選單用）。空間不夠會自動往上開、不會超出螢幕。 */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, useWindowDimensions, View, type HostInstance } from "react-native";
import { useLayer } from "../layers/use-layer.ts";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { useVisible } from "../theme/visible";
import { Overlay } from "./overlay";

export type Anchor = { x: number; y: number; w: number; h: number };
/** 量按鈕的位置：`const { ref, anchor, open, close } = useAnchor()`。 */
export function useAnchor() {
  const ref = useRef<HostInstance>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const open = useCallback(() => ref.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h })), []);
  const close = useCallback(() => setAnchor(null), []);
  return { ref, anchor, open, close };
}

export function Popover({ anchor, onClose, children, width, label, align = "start" }: { anchor: Anchor; onClose: () => void; children: ReactNode; width?: number; label?: string; align?: "start" | "end" }) {
  const { c } = useTheme();
  const win = useWindowDimensions();
  const { height } = useVisible();
  useLayer(true, onClose);
  const w = Math.min(win.width - 24, width ?? Math.max(anchor.w, 200));
  const left = Math.min(Math.max(12, align === "end" ? anchor.x + anchor.w - w : anchor.x), win.width - 12 - w);
  const below = height - (anchor.y + anchor.h) - 16;
  const up = below < 220 && anchor.y > below;
  return (
    <Overlay label={label}>
      <Pressable aria-label="關閉" tabIndex={-1} onPress={onClose} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <View
        {...({ dataSet: { in: "fade" } } as object)}
        style={{ position: "absolute", left, width: w, ...(up ? { bottom: win.height - anchor.y + 6 } : { top: anchor.y + anchor.h + 6 }), maxHeight: Math.min(420, Math.max(160, up ? anchor.y - 16 : below)), borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, boxShadow: shadow.float, overflow: "hidden" }}
      >
        <ScrollView {...({ dataSet: { scroll: "menu" } } as object)} contentContainerStyle={{ padding: 6 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    </Overlay>
  );
}

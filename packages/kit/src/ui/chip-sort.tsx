/** 可以換順序的膠囊標籤：長按拖著走，鍵盤用左右鍵；右邊的叉叉拿掉。 */
import { useRef } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { useChipDrag } from "./chip-drag";
import type { DragBox } from "./drag-types.ts";
import { Icon } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export function ChipSort({ items, onChange, onDrop, disabled = false }: { items: readonly string[]; onChange: (next: string[]) => void; onDrop: (item: string) => void; disabled?: boolean }) {
  const { c, sz, sp } = useTheme();
  const box = useRef<DragBox>(null);
  const put = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  useChipDrag(box, put, disabled);
  const key = (i: number) => (e: { key: string; preventDefault: () => void }) => {
    const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (by && !disabled) (e.preventDefault(), put(i, i + by));
  };
  return (
    <View ref={box as never} style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
      {items.map((x, i) => (
        <View
          key={x}
          {...({ dataSet: { chip: "" }, tabIndex: disabled ? undefined : 0, onKeyDown: key(i) } as object)}
          aria-label={disabled ? x : `${x}，第 ${i + 1} 個，長按可以拖，也可以按左右鍵換順序`}
          style={[{ flexDirection: "row", alignItems: "center", minHeight: sz(40), maxWidth: "100%", paddingLeft: sp(14), paddingRight: disabled ? sp(14) : 0, borderRadius: 99, backgroundColor: c.accentSoft }, { userSelect: "none", WebkitTouchCallout: "none", cursor: disabled ? undefined : "grab" } as object]}
        >
          <Text variant="callout" bold tone="accent" style={{ flexShrink: 1 }}>
            {x}
          </Text>
          {disabled ? null : (
            <Press label={`拿掉${x}`} onPress={() => onDrop(x)} style={{ minWidth: sz(40), minHeight: sz(40), alignItems: "center", justifyContent: "center" }}>
              <Icon name="close" size={16} color={c.accentText} />
            </Press>
          )}
        </View>
      ))}
    </View>
  );
}

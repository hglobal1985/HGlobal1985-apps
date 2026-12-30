/**
 * 可以自己排順序的清單（後台排順序用）。左邊的把手一碰就能拖，手指長按整列也能拖，鍵盤用上下鍵。
 *   <SortList items={list} keyOf={(x) => x.id} label={(x) => x.title} onChange={setList} render={(x) => <ListRow title={x.title} />} />
 * 二、三十筆以內用這個；很長的清單（課程的教材）在編輯工作室有自己的做法。手機 App 版不能拖，把手換成上下兩個箭頭。
 */
import { useRef, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { useDrag } from "./drag";
import type { DragBox } from "./drag-types.ts";
import { Icon } from "./icon";
import { IconButton } from "./icon-button.tsx";

export type SortListProps<T> = {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** 給報讀的人聽的名字。 */
  label: (item: T) => string;
  onChange: (next: T[]) => void;
  render: (item: T, index: number) => ReactNode;
  disabled?: boolean;
  /** 把手固定在最上面、對齊第一行多高（一列可以展開很長的時候用）；不給＝上下置中。 */
  gripTop?: number;
};
export function SortList<T>({ items, keyOf, label, onChange, render, disabled, gripTop }: SortListProps<T>) {
  const { c, sz } = useTheme();
  const box = useRef<DragBox>(null);
  const keys = items.map(keyOf);
  const put = (key: string, before: string | null) => {
    const me = items[keys.indexOf(key)];
    if (!me || key === before) return;
    const rest = items.filter((x) => x !== me);
    const at = before === null ? rest.length : rest.findIndex((x) => keyOf(x) === before);
    const next = [...rest.slice(0, at), me, ...rest.slice(at)];
    if (next.some((x, i) => x !== items[i])) onChange(next);
  };
  const step = (key: string, by: -1 | 1) => {
    const i = keys.indexOf(key);
    if (by === -1 ? i > 0 : i < items.length - 1) put(key, by === -1 ? keys[i - 1]! : (keys[i + 2] ?? null));
  };
  useDrag(box, { lifted: `${shadow.lift}, 0px 0px 0px 2.5px ${c.gold}`, can: () => !disabled, fits: () => true, drop: put, step });
  const web = Platform.OS === "web";
  return (
    <View ref={box as never}>
      {items.map((x, i) => (
        <View key={keyOf(x)} {...({ dataSet: { slot: keyOf(x) } } as object)}>
          <View style={{ flexDirection: "row", alignItems: "center", minHeight: sz(48), backgroundColor: c.surface, borderRadius: 12, borderBottomWidth: i < items.length - 1 ? 1 : 0, borderBottomColor: c.border }}>
            {disabled || items.length < 2 ? null : web ? (
              <View {...({ dataSet: { grip: "" }, tabIndex: 0 } as object)} role="button" aria-label={`移動「${label(x)}」，可以拖，也可以按上下鍵`} style={[{ width: sz(40), ...(gripTop ? { alignSelf: "flex-start", height: gripTop } : { alignSelf: "stretch" }), alignItems: "center", justifyContent: "center" }, { touchAction: "none", cursor: "grab", userSelect: "none" } as object]}>
                <Icon name="ph-dots-six-vertical-bold" size={22} color={c.textMuted} />
              </View>
            ) : (
              <View>
                <IconButton icon="chevron-up" label={`「${label(x)}」往上`} onPress={() => step(keyOf(x), -1)} />
                <IconButton icon="chevron-down" label={`「${label(x)}」往下`} onPress={() => step(keyOf(x), 1)} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>{render(x, i)}</View>
          </View>
        </View>
      ))}
    </View>
  );
}

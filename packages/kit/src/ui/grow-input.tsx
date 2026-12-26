/**
 * 會自己長高的輸入框（聊天、留言）：平常一行，打多了往下長到 rows 行，再多就在裡面捲。
 * iPhone 的瀏覽器還不會讓輸入框自己長高，所以後面墊一份看不見、一模一樣的字來撐高度；不用量、也不會跳一下。
 *   <GrowInput value={text} onChangeText={setText} size={17} rows={6} minHeight={44} color={c.text} placeholder="輸入訊息" />
 */
import type { Ref } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "../theme/theme.tsx";

export type GrowInputProps = Omit<TextInputProps, "style" | "multiline"> & {
  ref?: Ref<React.ComponentRef<typeof TextInput>>;
  value: string;
  /** 字級（會跟著平板和「簡單畫面」放大）。手機上不可以小於 16，不然一點輸入框整個畫面會被放大。 */
  size?: number;
  /** 最多長到幾行。 */
  rows?: number;
  /** 只有一行時多高。 */
  minHeight?: number;
  color?: string;
  /** 左右留多少。 */
  pad?: number;
};
export function GrowInput({ ref, value, size = 16, rows = 6, minHeight = 44, color, pad = 14, ...rest }: GrowInputProps) {
  const { c, fs, sz } = useTheme();
  const [font, high] = [fs(size), sz(minHeight)];
  const line = Math.round(font * 1.4);
  const top = Math.max(4, Math.floor((high - line) / 2));
  const same = { fontSize: font, lineHeight: line, paddingHorizontal: pad, paddingVertical: top, color: color ?? c.text };
  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: high, maxHeight: line * rows + top * 2, overflow: "hidden" }}>
      <Text aria-hidden style={[same, { opacity: 0, minHeight: high }, { whiteSpace: "pre-wrap", overflowWrap: "anywhere", pointerEvents: "none" } as object]}>
        {/* 最後面加一個看不見的字：剛按換行時，那一行也算進高度。還沒打字時撐到看得完提示的字（字放很大時會換行）。 */}
        {`${value || rest.placeholder || ""}\u200b`}
      </Text>
      <TextInput
        {...rest}
        ref={ref}
        value={value}
        multiline
        placeholderTextColor={rest.placeholderTextColor ?? c.textMuted}
        style={[same, { position: "absolute", inset: 0, textAlignVertical: "top" }, { outlineStyle: "none", resize: "none", overflowY: "auto", overflowWrap: "anywhere" } as object]}
      />
    </View>
  );
}

/**
 * 輸入格子右邊的「貼上」：把剛剛複製的放進來；格子裡有東西以後變成「清除」（杜杜龍 2026-12-27：全站要貼網址的地方都一樣）。
 * 不用自己放：`<Field kind="url">` 自動就有，其他要貼東西的格子加 `paste`。
 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { flashText } from "./flash.ts";
import { Press } from "./press";
import { pasteText } from "./share";
import { Text } from "./text.tsx";
import { undoBar } from "./undo.ts";

/** 貼進來就被收走的格子（新增內容：認出來的網址排到下面）：on＝已經收了東西，clear＝把收走的清掉。 */
export type Taken = { on: boolean; clear: () => void };
type Props = { value: string; onChange: (v: string) => void; multiline?: boolean; taken?: Taken };

/** 只放一個網址的格子：複製到的文字前後常常還有別的字，只留網址。 */
export const oneUrl = (text: string): string => /https?:\/\/\S+/.exec(text)?.[0] ?? text.trim();

export function PasteButton({ value, onChange, multiline, taken }: Props) {
  const { sp } = useTheme();
  const paste = async () => {
    const text = await pasteText();
    if (text?.trim()) onChange(multiline ? text.trim() : oneUrl(text));
    else flashText(text === null ? "讀不到剪貼簿，請長按格子選「貼上」" : "還沒有複製東西，請先複製", "bad");
  };
  const clear = () => {
    if (value) {
      onChange("");
      // 一整段字清掉要重打很久，給他反悔；一行的再貼一次就好。
      if (multiline) undoBar("已清除", () => onChange(value));
    } else taken?.clear();
  };
  const full = !!value || !!taken?.on;
  return (
    <View style={{ flexDirection: "row", gap: sp(6), marginRight: -sp(8) }}>
      {!full || (!value && taken?.on) ? <Tap label={full ? "再貼" : "貼上"} onPress={() => void paste()} /> : null}
      {full ? <Tap label="清除" quiet onPress={clear} /> : null}
    </View>
  );
}
function Tap({ label, quiet, onPress }: { label: string; quiet?: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press label={label} onPress={onPress} style={{ minHeight: sz(46), justifyContent: "center" }}>
      <View style={{ minHeight: sz(34), justifyContent: "center", paddingHorizontal: sp(12), borderRadius: 11, borderWidth: 1, borderColor: quiet ? c.border : c.accent, backgroundColor: quiet ? c.surface : c.accent }}>
        <Text variant="callout" bold lines={1} style={{ color: quiet ? c.text : c.textOnAccent }}>
          {label}
        </Text>
      </View>
    </Press>
  );
}

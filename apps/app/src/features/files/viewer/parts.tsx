/** 看檔案的畫面共用的兩塊：中間的一句話（讀取中、打不開）、下面的大小拉桿。 */
import { View } from "react-native";
import { useDeviceInsets, useTheme } from "@kit/theme";
import { ProgressBar, Slider, Text } from "@kit/ui";
import { paper } from "./paper.ts";

export function Note({ text, progress }: { text: string; progress?: number }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flex: 1, minHeight: 240, alignItems: "center", justifyContent: "center", gap: sp(12), padding: sp(24) }}>
      <Text center style={{ color: c.textOnAccent }}>
        {text}
      </Text>
      {progress === undefined ? null : (
        <View style={{ width: 240 }}>
          <ProgressBar value={progress} height={8} color={c.gold} />
        </View>
      )}
    </View>
  );
}
export function Bar({ text, value, onChange, percent }: { text: string; /** 0～1。 */ value: number; onChange: (v: number) => void; percent: number }) {
  const { c, sp } = useTheme();
  const safe = useDeviceInsets();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(14), paddingTop: 6, paddingBottom: safe.bottom + 6, backgroundColor: paper.strip }}>
      <Text variant="callout" bold style={{ color: c.textOnAccent, flexShrink: 1 }}>
        {text}
      </Text>
      <View style={{ flex: 1, minWidth: 90 }}>
        <Slider label="大小" valueText={`${percent}%`} value={value} onChange={onChange} onDark />
      </View>
      <Text variant="callout" style={{ color: c.textOnAccent, width: 52, textAlign: "right" }}>
        {percent}%
      </Text>
    </View>
  );
}

/** 聲音檔的固定格式：全站存聲音都用這一種，可以整段複製給別的 AI（內容在 shared/opus.ts）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, copyText, FormBlock, Text } from "@kit/ui";
import { OPUS_FACTS, OPUS_NOTE } from "@shared/opus.ts";

export function OpusCard() {
  const { sp } = useTheme();
  return (
    <FormBlock title="聲音檔的固定格式" hint="2027 年 1 月 2 日定案，安卓和 iPad 都測過。聽課用的聲音、文字轉語音，存檔都用這一種。">
      <View style={{ gap: sp(6) }}>
        {OPUS_FACTS.map(([k, v]) => (
          <View key={k} style={{ flexDirection: "row", flexWrap: "wrap", columnGap: sp(12), justifyContent: "space-between" }}>
            <Text tone="muted">{k}</Text>
            <Text bold>{v}</Text>
          </View>
        ))}
      </View>
      <Button fullWidth variant="secondary" icon="copy-outline" label="複製，貼給其他的 AI" onPress={() => void copyText(OPUS_NOTE, "複製好了，貼給其他的 AI")} />
    </FormBlock>
  );
}

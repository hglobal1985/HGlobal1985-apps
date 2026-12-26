/** 簡單畫面的首頁最上面：一顆大麥克風，說完直接帶去找課看結果。 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Card, Icon, Press, Text } from "@kit/ui";
import { useVoice } from "@kit/voice";
import { Talk } from "../find/talk.tsx";

export function SayCard() {
  const { c, sz, sp } = useTheme();
  const [heard, setHeard] = useState("");
  const voice = useVoice({ quick: true, onText: setHeard, onEnd: (q) => go(`/find?q=${encodeURIComponent(q)}`) });
  const start = () => {
    setHeard("");
    voice.toggle();
  };
  return (
    <Card>
      {voice.on ? (
        <Talk text={heard} onDone={voice.toggle} onCancel={voice.cancel} />
      ) : (
        <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
          <Press label="按一下，用說的找" onPress={start} style={{ width: sz(96), height: sz(96), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accent }}>
            <Icon name="mic" size={48} color={c.textOnAccent} />
          </Press>
          <View style={{ alignItems: "center" }}>
            <Text variant="title" center>
              按一下，用說的
            </Text>
            <Text bold center>
              說錯字不用改，都能找得到
            </Text>
            <Text tone="muted" center>
              例如「王老師」「表揚大會」「淨水器」
            </Text>
          </View>
        </View>
      )}
    </Card>
  );
}

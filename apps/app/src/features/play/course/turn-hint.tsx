/**
 * 「轉橫式會自動全螢幕」：手機直拿、每支影片開始播的時候，在課名下面那一行出現 3 秒，然後變回原本的字。
 * 不蓋在影片上；按「不再提醒」以後這支手機都不再出現（和舊網站同一個記號，按過的人不用再按）。
 */
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Press, Text } from "@kit/ui";
import { playing } from "../player/store.ts";
import { isSound } from "../player/types.ts";
import { canTurn } from "../player/wide";

const OFF = "hglobal:learn:rotate-hint-off";

export function TurnHint({ course, children }: { course: string; children: ReactNode }) {
  const { c, sp } = useTheme();
  const film = playing.use((n) => (n.on && n.moved && n.track?.place === course && !isSound(n.track.source) ? n.track.key : null));
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!film || !canTurn() || kv.get(OFF) === "1") return;
    setOn(true);
    const t = setTimeout(() => setOn(false), 3000);
    return () => (clearTimeout(t), setOn(false));
  }, [film]);
  const never = () => {
    kv.set(OFF, "1");
    setOn(false);
  };
  // 原本的字留在下面撐著高度，換來換去底下的東西才不會跳。
  return (
    <View>
      <View aria-hidden={on} style={{ opacity: on ? 0 : 1 }}>
        {children}
      </View>
      {on ? (
        <View style={{ position: "absolute", inset: 0, flexDirection: "row", alignItems: "flex-start", backgroundColor: c.background }}>
          <Text variant="callout" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            轉橫式會自動全螢幕
          </Text>
          <Press onPress={never} squeeze="none" style={{ paddingVertical: 13, marginVertical: -13, paddingHorizontal: sp(8) }}>
            <Text variant="callout" tone="accent" bold>
              不再提醒
            </Text>
          </Press>
        </View>
      ) : null}
    </View>
  );
}

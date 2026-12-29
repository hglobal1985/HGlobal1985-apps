/** 問 AI 輸入框最左邊那一顆扭蛋（原本是「＋」，問 AI 用不到）：寫著還有幾題，按了進扭蛋；在扭蛋裡按就回聊天。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import { CountPill, IconButton, Press } from "@kit/ui";
import type { ChatColors } from "../../chat/look.ts";

/** 一顆小扭蛋。 */
export function Egg({ size, color = gacha.caps[0][1], off }: { size: number; color?: string; off?: string }) {
  const line = Math.max(1.5, size * 0.065);
  return (
    <View style={{ width: size, height: size, borderRadius: size, borderWidth: line, borderColor: off ?? gacha.ink, backgroundColor: gacha.white, overflow: "hidden" }}>
      <View style={{ position: "absolute", left: 0, right: 0, top: size * 0.5 - line, bottom: 0, backgroundColor: off ?? color, borderTopWidth: line, borderColor: off ?? gacha.ink }} />
      <View style={{ position: "absolute", left: size * 0.17, top: size * 0.13, width: size * 0.24, height: size * 0.14, borderRadius: size, backgroundColor: off ?? color, opacity: 0.45, transform: [{ rotate: "-28deg" }] }} />
    </View>
  );
}
export function GachaKey({ count, on, colors, onPress }: { count: number; on: boolean; colors: ChatColors; onPress: () => void }) {
  const { sz } = useTheme();
  if (on) return <IconButton icon="ph-chats-circle-fill" label="回到聊天" size={30} color={colors.hint} onPress={onPress} />;
  return (
    <Press label={count ? `扭蛋抽問題，還有 ${count} 題` : "扭蛋抽問題，現在沒有題目"} onPress={onPress} style={{ width: sz(50), height: sz(50), alignItems: "center", justifyContent: "center" }}>
      <Egg size={sz(34)} off={count ? undefined : colors.hint} />
      {count ? (
        <View style={{ position: "absolute", top: sz(1), right: sz(0), borderRadius: 20, borderWidth: 1.5, borderColor: colors.bar }}>
          <CountPill count={count} tone="danger" small />
        </View>
      ) : null}
    </Press>
  );
}

import { Stack } from "expo-router";
import { View } from "react-native";
import { setReelBgAudio, useReelBgAudio } from "@/features/reels/reel-bg-pref";
import { space } from "@/theme/tokens";
import { AppText, Card, Check, Screen } from "@/ui";

/**
 * 短影音播放設定（杜杜龍 2026-12-22）：會員與訪客都可以用，按了就生效（記在這台裝置），沒有儲存鈕。
 * 離開短影音頁面（切到別的分頁、開別的頁、App 到背景、關螢幕）預設暫停影片與聲音；打開「離開後繼續播放聲音」＝像聽音檔一樣在背景繼續。
 */
export default function ReelsPlaySettings() {
  const bg = useReelBgAudio();
  const opts = [
    { on: false, title: "離開就暫停（預設）", sub: "離開短影音頁面，影片和聲音都停下來；回來從原本的地方繼續。" },
    { on: true, title: "離開後繼續播放聲音", sub: "像聽音檔一樣，離開短影音頁面聲音繼續播，播完自動接下一支；靜音時離開一樣會暫停。" },
  ];
  return (
    <Screen>
      <Stack.Screen options={{ title: "短影音播放" }} />
      <Card>
        <View style={{ gap: space.sm }}>
          <AppText variant="callout" style={{ fontWeight: "700" }}>離開短影音頁面時</AppText>
          {opts.map((o) => (
            <View key={o.title} style={{ gap: 2 }}>
              <Check label={o.title} value={bg === o.on} onChange={() => setReelBgAudio(o.on)} />
              <AppText variant="caption" tone="muted" style={{ paddingLeft: 34 }}>{o.sub}</AppText>
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  );
}

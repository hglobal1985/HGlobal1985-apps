/** 聊天首頁最上面的「打開手機通知」：這一台還收不到通知時才出現，可以關掉（關了三十天不再出現）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, flashText, Icon, IconButton, Text } from "@kit/ui";
import { InstallCard } from "@/shell/install/card.tsx";
import { howToUnblock, pushTurnedOff } from "./push";
import { snooze, snoozed } from "./push-again.ts";
import { usePush } from "./use-push.ts";

export default function PushAsk() {
  const { c, sp, sz } = useTheme();
  const { state, busy, turn } = usePush();
  const gone = snoozed.use();
  if (gone || !state || pushTurnedOff()) return null;
  if (state === "ios-needs-install") return <InstallCard close />;
  if (state !== "off" && state !== "denied") return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingVertical: 8, paddingLeft: sp(14), borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
      <Icon name="notifications-off-outline" size={26} color={c.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold>{state === "off" ? "有新訊息時，手機馬上告訴你" : "手機通知被關掉了"}</Text>
        {state === "denied" ? (
          <Text variant="caption" tone="muted">
            {`${howToUnblock().join("；")}。`}
          </Text>
        ) : null}
      </View>
      {state === "off" ? <Button size="small" label="打開通知" loading={busy} onPress={() => void turn(true).then((ok) => ok && flashText("已經打開手機通知", "good"))} /> : null}
      <IconButton icon="close" label="先不要" color={c.textMuted} onPress={snooze} />
    </View>
  );
}

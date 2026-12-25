/** 用說的：正在聽的時候整塊換成這個，聽到的字邊說邊出現；說完自動開始找。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Icon, Press, Text } from "@kit/ui";

export function Talk({ text, onDone, onCancel }: { text: string; onDone: () => void; onCancel: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <View style={{ alignItems: "center", gap: sp(18), paddingTop: sp(28) }}>
      <Press label="說完了" onPress={onDone} style={{ width: sz(116), height: sz(116), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.dangerFill, boxShadow: `0px 0px 0px ${sz(12)}px ${c.dangerSoft}` }}>
        <Icon name="mic" size={56} color={c.textOnAccent} />
      </Press>
      <View role="status" style={{ alignItems: "center", gap: sp(4), minHeight: sz(72) }}>
        <Text variant="title" center>
          {text || "請說，我在聽"}
        </Text>
        <Text tone="muted" center>
          {text ? "說完停一下就會開始找" : "例如「王老師」「表揚大會」「淨水器」"}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: sp(12), alignSelf: "stretch", maxWidth: 420, width: "100%", marginHorizontal: "auto" }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={onCancel} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth label="開始找" disabled={!text} onPress={onDone} />
        </View>
      </View>
    </View>
  );
}

/** 還不能看的封面：半透明黑底＋鎖＋原因。蓋在 Img 裡面用。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon } from "./icon";
import { Text } from "./text.tsx";

export function LockMask({ text, small }: { text: string; small?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", gap: 4, padding: 8, backgroundColor: "rgba(0,0,0,0.56)" }}>
      <Icon name="lock-closed" size={small ? 20 : 34} color={c.textOnAccent} />
      <Text variant={small ? "tiny" : "callout"} bold center lines={small ? 2 : 4} style={{ color: c.textOnAccent }}>
        {text}
      </Text>
    </View>
  );
}

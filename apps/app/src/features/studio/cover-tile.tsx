/** 挑封面的一格：圖和下面一行小字；選中的有綠框。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, type IconName, Img, Loading, Press, Text } from "@kit/ui";

type TileProps = { on: boolean; label: string; src: string | null; /** 沒有圖的時候放的圖示。 */ icon?: IconName; blank?: ReactNode; busy?: boolean; off: boolean; onPress: () => void };
export function Tile({ on, label, src, icon, blank, busy, off, onPress }: TileProps) {
  const { c } = useTheme();
  return (
    <View style={{ width: "33.333%", padding: 4 }}>
      <Press role="radio" aria-checked={on} label={`封面：${label}`} disabled={off} onPress={onPress} style={{ borderRadius: 15, padding: 3, borderWidth: 2.5, borderColor: on ? c.accent : c.surface }}>
        <Img src={src} w={130} ratio={16 / 9} radius={10} fallback={blank ?? <Center>{icon ? <Icon name={icon} size={24} color={c.textMuted} /> : null}</Center>}>
          {busy ? (
            <Center>
              <Loading />
            </Center>
          ) : null}
        </Img>
        <Text variant="caption" bold={on} center lines={1} tone={on ? "accent" : "muted"} style={{ paddingTop: 3 }}>
          {label}
        </Text>
      </Press>
    </View>
  );
}
export const Center = ({ children }: { children: ReactNode }) => <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>{children}</View>;

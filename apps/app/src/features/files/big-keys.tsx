/** 蓋在預覽圖正中間的大按鈕（照 LINE 雲頻道）：雲端檔案頁、課程頁的附件都用這一組。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { through, useTheme } from "@kit/theme";
import { Icon, type IconName, Press, Text } from "@kit/ui";

/** 一排放得下就並排，放不下換行，一律在正中間；why＝現在不能用的原因，寫在按鈕下面。 */
export function BigKeys({ children, why }: { children: ReactNode; why?: string }) {
  const { sp } = useTheme();
  return (
    <View style={[{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", alignContent: "center", flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 12 }, through]}>
      {children}
      {why ? (
        <View style={[{ width: "100%", alignItems: "center" }, through]}>
          <Dark style={{ borderRadius: 14, paddingHorizontal: sp(14), paddingVertical: sp(5) }}>
            <Text variant="callout" style={{ color: "white", textAlign: "center" }}>
              {why}
            </Text>
          </Dark>
        </View>
      ) : null}
    </View>
  );
}
/** off＝現在不能用：灰色，但是按得到，按了說原因。 */
export function BigKey({ icon, label, off, main, onPress }: { icon: IconName; label: string; off?: boolean; main?: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press label={label} aria-disabled={off} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(7), minHeight: sz(60), paddingHorizontal: sp(22), borderRadius: 99, backgroundColor: off ? "rgba(0,0,0,.6)" : main ? c.accent : c.surface, borderWidth: main ? 0 : 1.5, borderColor: c.accent, opacity: off ? 0.75 : 0.97 }}>
      <Icon name={off ? "lock-closed" : icon} size={28} color={off || main ? "white" : c.accentText} />
      <Text variant="title" bold style={{ color: off || main ? "white" : c.accentText }}>
        {label}
      </Text>
    </Press>
  );
}
/** 底圖是淺色的時候，白色的字和箭頭也要看得到。 */
export const Dark = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[{ borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.5)" }, style]}>{children}</View>;
/** 沒有圖可以看的（聲音、壓縮檔…）：淡淡的圖示放在按鈕上面，名稱寫在下面那一條。 */
export function BlankPic({ icon }: { icon: IconName }) {
  const { sz } = useTheme();
  return (
    <View aria-hidden style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: "50%", paddingBottom: sz(34), alignItems: "center", justifyContent: "center", opacity: 0.45 }}>
      <Icon name={icon} size={50} color="white" />
    </View>
  );
}

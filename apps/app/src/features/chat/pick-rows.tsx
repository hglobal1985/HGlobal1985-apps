/** ＋ 面板裡「我的雲端、課程教材」共用的樣子：一列一個，可以選好幾個，下面一顆「傳送」。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Icon, Img, Press, Text, type IconName } from "@kit/ui";

export function PickSheet({ title, n, word, onSend, onClose, children }: { title: string; n: number; word: string; onSend: () => void; onClose: () => void; children: ReactNode }) {
  const { sp } = useTheme();
  return (
    <BottomSheet tall title={title} onClose={onClose} closeLabel={false} footer={<Button fullWidth label={n ? `${word}（${n}）` : word} disabled={!n} onPress={onSend} />}>
      <View style={{ gap: sp(10) }}>{children}</View>
    </BottomSheet>
  );
}
export function PickRow({ title, sub, pic, icon, on, onPress }: { title: string; sub?: string; pic?: string | null; icon: IconName; /** 有沒有勾；undefined＝不能勾（資料夾）。 */ on?: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <Press label={title} role={on === undefined ? "button" : "checkbox"} aria-checked={on} onPress={onPress} squeeze="row" style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(64), paddingVertical: 4 }}>
      <View style={{ width: sz(72), height: sz(52), borderRadius: 10, overflow: "hidden", backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
        {pic ? <Img src={pic} w={72} fill clear alt="" fallback="none" /> : <Icon name={icon} size={26} color={c.accentText} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={2}>
          {title}
        </Text>
        {sub ? (
          <Text variant="caption" tone="muted" lines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {on === undefined ? <Icon name="chevron-forward" size={20} color={c.textMuted} /> : <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={28} color={on ? c.accent : c.border} />}
    </Press>
  );
}

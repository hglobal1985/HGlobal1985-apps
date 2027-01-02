/** 提示條的樣子（用到才下載）。 */
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setViewAs } from "@kit/session";
import { goAway, herePath } from "@kit/session/old";
import { useTheme } from "@kit/theme";
import { Icon, Press, Text, type IconName } from "@kit/ui";
import { KIND_LABEL, KINDS } from "@shared/member.ts";
import { type SkinId, skinName } from "@shared/festival.ts";
import type { PreviewInfo } from "@shared/ops.ts";
import { later, skipPreview } from "./bars.tsx";
import { updateNow } from "./watch";

const KIND: Record<string, string> = { ...Object.fromEntries(KINDS.map((k) => [`kind:${k}`, KIND_LABEL[k]])), "kind:guest": "還沒登入的人" };

export default function BarRows({ viewAs, name, offline, newer, pre, worn, look }: { viewAs: string | null; name: string | null; offline: boolean; newer: boolean; pre: PreviewInfo | null; /** 正在試用哪一款佈景（後台「節日佈景」）。 */ worn: SkinId | null; look: { id: string; note: string } | null }) {
  const { c } = useTheme();
  const safe = useSafeAreaInsets();
  const rows = [
    pre ? <Row key="pre" icon="flask-outline" color={c.warning} text={["預覽版", pre.note || pre.changes[0]].filter(Boolean).join("・")} button="離開" onPress={() => goAway("/preview/off")} /> : null,
    worn ? <Row key="worn" icon="color-palette-outline" color={c.warning} text={`試用「${skinName(worn)}」・只有你看得到`} button="結束試用" onPress={() => goAway(`/preview/skin/off?to=${encodeURIComponent(herePath())}`)} /> : null,
    look ? <Row key="look" icon="flask-outline" color={c.warning} text={`有新的預覽版${look.note ? `：${look.note}` : ""}`} button="進去看" onPress={() => goAway("/preview")} onClose={() => skipPreview(look.id)} /> : null,
    viewAs ? <Row key="as" icon="eye-outline" color={c.warning} text={`現在看到的是「${KIND[viewAs] ?? name ?? "別人"}」的畫面，只能看`} button="結束檢視" onPress={() => setViewAs(null)} /> : null,
    offline ? <Row key="off" icon="cloud-offline-outline" color={c.textMuted} text="現在沒有網路，看到的是上次存下來的內容" /> : null,
    newer ? <Row key="new" icon="sparkles" color={c.accent} text="網站有新版了" button="馬上更新" onPress={updateNow} onClose={() => later.set(true)} /> : null,
  ].filter(Boolean);
  return <View style={{ paddingTop: safe.top, backgroundColor: c.bar, zIndex: 3 }}>{rows}</View>;
}
function Row({ icon, color, text, button, onPress, onClose }: { icon: IconName; color: string; text: string; button?: string; onPress?: () => void; onClose?: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <View role="status" style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingLeft: sp(14), paddingRight: sp(6), minHeight: sz(44), backgroundColor: color }}>
      <Icon name={icon} size={20} color={c.textOnAccent} />
      <Text variant="callout" bold style={{ flex: 1, color: c.textOnAccent }}>
        {text}
      </Text>
      {button && onPress ? (
        <Press onPress={onPress} style={{ minHeight: sz(36), justifyContent: "center", paddingHorizontal: sp(14), borderRadius: 999, borderWidth: 1.5, borderColor: c.textOnAccent }}>
          <Text variant="callout" bold style={{ color: c.textOnAccent }}>
            {button}
          </Text>
        </Press>
      ) : null}
      {onClose ? (
        <Press label="先不要" onPress={onClose} style={{ width: sz(40), height: sz(44), alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" size={20} color={c.textOnAccent} />
        </Press>
      ) : null}
    </View>
  );
}

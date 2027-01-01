/** 可以收合的一塊：按標題展開。`<Fold title="進階設定" count={3}>…</Fold>` */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type FoldProps = { title: string; sub?: string; icon?: IconName; count?: number | string | null; right?: ReactNode; defaultOpen?: boolean; /** 自己管開關時給這兩個。 */ open?: boolean; onOpen?: (open: boolean) => void; /** 內容往右縮、左邊一條綠線（章節裡的東西）。 */ nest?: boolean; /** 收起來時內容還在、只是看不到：裡面填到一半的不會不見。 */ keep?: boolean; children?: ReactNode };
export function Fold({ title, sub, icon, count, right, defaultOpen = false, open: given, onOpen, nest, keep, children }: FoldProps) {
  const { c, sz, sp } = useTheme();
  const [own, setOwn] = useState(defaultOpen);
  const open = given ?? own;
  const flip = () => {
    setOwn(!open);
    onOpen?.(!open);
  };
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Press squeeze="row" aria-expanded={open} onPress={flip} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(52), paddingVertical: sp(6) }}>
          <Icon name={open ? "chevron-down" : "chevron-forward"} size={20} color={c.accentText} />
          {icon ? <Icon name={icon} size={22} color={c.accentText} /> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="headline">{title}</Text>
            {sub ? (
              <Text variant="caption" tone="muted">
                {sub}
              </Text>
            ) : null}
          </View>
          <CountPill count={count} />
        </Press>
        {right}
      </View>
      {open || keep ? <View style={[open ? null : { display: "none" }, nest ? { marginLeft: sp(9), paddingLeft: sp(14), borderLeftWidth: 2, borderLeftColor: c.accentSoft, gap: sp(8), paddingBottom: sp(8) } : { gap: sp(12), paddingBottom: sp(12) }]}>{children}</View> : null}
    </View>
  );
}

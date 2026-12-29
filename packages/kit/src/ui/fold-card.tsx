/**
 * 收合卡片：平常只有一列（圖示＋標題＋小字，右邊可以放小圖），點一下整張展開；箭頭在最右邊。
 * 課程頁「上台的人」「活動資訊」用的。`<FoldCard icon="calendar-outline" title="活動資訊" sub="日期、地點、主辦等">…</FoldCard>`
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Card } from "./card.tsx";
import { CountPill } from "./count-pill.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { FOLD } from "./sizes.ts";
import { Text } from "./text.tsx";

export type FoldCardProps = {
  title: string;
  icon: IconName;
  sub?: string;
  count?: number;
  /** 收起來時右邊放的（小頭像）；打開以後裡面就看得到，不再畫。 */
  peek?: ReactNode;
  defaultOpen?: boolean;
  children?: ReactNode;
};
export function FoldCard({ title, icon, sub, count, peek, defaultOpen = false, children }: FoldCardProps) {
  const { c, sz, sp } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card bare gap={0}>
      <Press squeeze="row" aria-expanded={open} onPress={() => setOpen(!open)} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(FOLD.height), paddingHorizontal: sp(14), paddingVertical: sp(8) }}>
        <Icon name={icon} size={FOLD.icon} color={c.accentText} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <Text variant="headline" role="heading" lines={1} style={{ flexShrink: 1 }}>
              {title}
            </Text>
            <CountPill count={count} />
          </View>
          {sub && !open ? (
            <Text variant="caption" tone="muted" lines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {open ? null : peek}
        <Icon name={open ? "chevron-up" : "chevron-down"} size={22} color={c.textMuted} />
      </Press>
      {open ? <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingHorizontal: sp(6), paddingVertical: sp(4) }}>{children}</View> : null}
    </Card>
  );
}

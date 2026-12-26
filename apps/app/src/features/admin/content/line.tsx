/** 清單的一列：左邊勾選、點其他地方打開來編輯；已經勾了別的，點哪裡都是勾。手機三行，電腦排成一欄一欄。 */
import { View } from "react-native";
import { go } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { fromPic, Icon, Img, Pill, type PillTone, Press, Text } from "@kit/ui";
import { LIB_KIND, LIB_STATE, type LibRow, type LibState } from "@shared/library.ts";

const TONE: Record<LibState, PillTone> = { published: "success", draft: "muted", archived: "warning" };
export type LineProps = { x: LibRow; on: boolean; /** 已經有勾別的了。 */ picking: boolean; flip: () => void; first: boolean; last: boolean };
export function Line({ x, on, picking, flip, first, last }: LineProps) {
  const { c, sz, sp } = useTheme();
  const { large } = useLayout();
  const edge = large ? 22 : 18;
  const n = x.n ? `${x.n.toLocaleString("en-US")} ${x.unit}` : "";
  const kind = `${LIB_KIND[x.kind]}・${x.sub}`;
  return (
    <View
      style={{
        flexDirection: "row", alignItems: "center", backgroundColor: on ? c.accentSoft : c.surface, paddingRight: sp(large ? 18 : 12),
        borderTopLeftRadius: first ? edge : 0, borderTopRightRadius: first ? edge : 0, borderBottomLeftRadius: last ? edge : 0, borderBottomRightRadius: last ? edge : 0, borderBottomWidth: last ? 0 : 1, borderColor: c.border,
      }}
    >
      <Press role="checkbox" aria-checked={on} label={`${on ? "不選" : "選"}${x.title}`} onPress={flip} style={{ width: sz(large ? 54 : 46), alignSelf: "stretch", alignItems: "center", justifyContent: "center" }}>
        <Icon name={on ? "ph-check-square-fill" : "ph-square"} size={28} color={on ? c.accent : c.textMuted} />
      </Press>
      <Press squeeze="row" label={picking ? `${on ? "不選" : "選"}${x.title}` : `編輯${x.title}`} onPress={() => (picking ? flip() : go(x.edit))} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(10) }}>
        <View style={{ width: sz(large ? 104 : 88), aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
          <Img {...fromPic(x.pic)} w={large ? 104 : 88} ratio={16 / 9} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text bold lines={2}>
            {x.title}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {x.at ? `${kind}・${x.at}` : kind}
          </Text>
          {large ? null : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6), marginTop: 2 }}>
              <Pill tone={TONE[x.state]} label={LIB_STATE[x.state]} />
              <Text variant="caption" tone="muted" lines={1} style={{ flex: 1 }}>
                {[x.who, n].filter(Boolean).join("・")}
              </Text>
            </View>
          )}
        </View>
        {large ? (
          <>
            <View style={{ width: sz(84) }}>
              <Pill tone={TONE[x.state]} label={LIB_STATE[x.state]} />
            </View>
            <Text variant="callout" tone="muted" lines={2} style={{ width: sz(132) }}>
              {x.who}
            </Text>
            <Text variant="callout" tone="muted" lines={1} style={{ width: sz(92), textAlign: "right" }}>
              {n}
            </Text>
          </>
        ) : null}
      </Press>
    </View>
  );
}

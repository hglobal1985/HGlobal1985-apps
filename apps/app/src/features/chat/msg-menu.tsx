/** 長按訊息：深色的一條選單，出現在那一則上面，放不下就在下面。不能用的變灰，按了說原因。 */
import { Pressable, useWindowDimensions, View } from "react-native";
import { useLayer } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { chatMark, shadow } from "@kit/theme/tokens.ts";
import { flashText, Icon, Overlay, Press, Text, type Anchor, type IconName } from "@kit/ui";

export type MenuPick = { key: string; label: string; icon: IconName; /** 不能用的原因。 */ why?: string; act: () => void };
const H = 88;
export default function MsgMenu({ at, picks, onClose }: { at: Anchor; picks: MenuPick[]; onClose: () => void }) {
  const { c } = useTheme();
  const win = useWindowDimensions();
  useLayer(true, onClose);
  const w = Math.min(win.width - 24, picks.length * 90);
  const left = Math.min(Math.max(12, at.x + at.w / 2 - w / 2), win.width - 12 - w);
  const top = at.y - H - 10 > 60 ? at.y - H - 10 : Math.min(win.height - H - 24, at.y + at.h + 10);
  return (
    <Overlay label="這一則訊息可以做的事">
      <Pressable aria-label="關閉" tabIndex={-1} onPress={onClose} {...({ onContextMenu: (e: { preventDefault: () => void }) => (e.preventDefault(), onClose()) } as object)} style={{ position: "absolute", inset: 0 }} />
      <View {...({ dataSet: { in: "pop" } } as object)} style={{ position: "absolute", left, top, width: w, height: H, borderRadius: 14, backgroundColor: chatMark.menu, flexDirection: "row", boxShadow: shadow.float, overflow: "hidden" }}>
        {picks.map((p) => (
          <Press
            key={p.key}
            label={p.why ? `${p.label}（${p.why}）` : p.label}
            onPress={() => {
              if (p.why) return flashText(p.why, "bad");
              onClose();
              p.act();
            }}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, opacity: p.why ? 0.4 : 1 }}
          >
            <Icon fixed name={p.icon} size={26} color={c.textOnAccent} />
            <Text fixed style={{ color: c.textOnAccent, fontSize: 14, lineHeight: 18 }}>
              {p.label}
            </Text>
          </Press>
        ))}
      </View>
    </Overlay>
  );
}

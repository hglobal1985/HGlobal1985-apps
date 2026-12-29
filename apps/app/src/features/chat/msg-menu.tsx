/** 長按訊息：深色的小選單，大小、格線、尖角、圖示都照 LINE（杜杜龍 2026-12-29）。出現在那一則上面，放不下就在下面。不能用的變灰，按了說原因。 */
import { Pressable, useWindowDimensions, View } from "react-native";
import { useLayer } from "@kit/layers";
import { chatMark, shadow } from "@kit/theme/tokens.ts";
import { useTheme } from "@kit/theme";
import { flashText, Icon, Overlay, Press, Text, type Anchor } from "@kit/ui";
import type { MenuPick } from "./menu-pick.ts";

/** 一格 71×64，和 LINE 一樣；手機比較窄、格子比較多時平均縮小，一定排成一列。 */
const W = 71;
const H = 64;
const SIDE = 8;
/** 尖角多高、離泡泡多遠。 */
const TIP = 6;
const GAP = 2;
export default function MsgMenu({ at, picks, onClose }: { at: Anchor; picks: MenuPick[]; onClose: () => void }) {
  const { c } = useTheme();
  const win = useWindowDimensions();
  useLayer(true, onClose);
  const w = Math.min(win.width - SIDE * 2, picks.length * W);
  const mid = at.x + at.w / 2;
  const left = Math.min(Math.max(SIDE, mid - w / 2), win.width - SIDE - w);
  const far = H + TIP + GAP;
  const above = at.y - far > 60;
  const below = !above && at.y + at.h + far < win.height - 24;
  const top = above ? at.y - far : below ? at.y + at.h + TIP + GAP : Math.max(60, win.height / 2 - H);
  const tip = Math.min(Math.max(14, mid - left), w - 14);
  return (
    <Overlay label="這一則訊息可以做的事">
      <Pressable aria-label="關閉" tabIndex={-1} onPress={onClose} {...({ onContextMenu: (e: { preventDefault: () => void }) => (e.preventDefault(), onClose()) } as object)} style={{ position: "absolute", inset: 0 }} />
      <View {...({ dataSet: { in: "pop" } } as object)} style={{ position: "absolute", left, top, width: w, height: H }}>
        <View style={{ flex: 1, borderRadius: 9, backgroundColor: chatMark.menu, flexDirection: "row", boxShadow: shadow.float, overflow: "hidden" }}>
          {picks.map((p, i) => (
            <Press
              key={p.key}
              label={p.why ? `${p.label}（${p.why}）` : p.label}
              onPress={() => {
                if (p.why) return flashText(p.why, "bad");
                onClose();
                p.act();
              }}
              style={{ flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", gap: 6, borderLeftWidth: i ? 1 : 0, borderLeftColor: chatMark.menuLine }}
            >
              <View style={{ alignItems: "center", gap: 6, opacity: p.why ? 0.4 : 1 }}>
                <Icon fixed name={p.icon} size={21} color={c.textOnAccent} />
                <Text fixed lines={1} style={{ color: chatMark.menuText, fontSize: 11, lineHeight: 14, fontWeight: "400" }}>
                  {p.label}
                </Text>
              </View>
            </Press>
          ))}
        </View>
        {above || below ? (
          <View style={{ position: "absolute", left: tip - TIP, [above ? "bottom" : "top"]: -TIP, width: 0, height: 0, borderLeftWidth: TIP, borderRightWidth: TIP, borderLeftColor: "transparent", borderRightColor: "transparent", ...(above ? { borderTopWidth: TIP, borderTopColor: chatMark.menu } : { borderBottomWidth: TIP, borderBottomColor: chatMark.menu }) }} />
        ) : null}
      </View>
    </Overlay>
  );
}

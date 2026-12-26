/** 聊天的分類：全部、好友、中心、上線、下線。一定在同一列，放不下就一起縮。「中心」亮著時再按一次＝會後會。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { CountPill, Icon, Press, Text } from "@kit/ui";
import { CHAT_TAB_LABEL, type ChatTab } from "@shared/chat.ts";

const SHOWN = ["all", "friend", "center", "up", "down"] as const;
export function Tabs({ value, onChange, unread, amgFirst }: { value: ChatTab; onChange: (t: ChatTab) => void; unread?: Partial<Record<ChatTab, number>>; /** 這個中心一開始就顯示「會後會」（後台設定）。 */ amgFirst?: boolean }) {
  const { c, sp, sz } = useTheme();
  return (
    <View role="tablist" style={{ flexDirection: "row", gap: sp(6) }}>
      {SHOWN.map((slot) => {
        const pair = slot === "center";
        const on = value === slot || (pair && value === "amg");
        const t: ChatTab = pair ? (on ? value : amgFirst ? "amg" : "center") : slot;
        const n = pair ? (unread?.center ?? 0) + (unread?.amg ?? 0) : (unread?.[slot] ?? 0);
        const ink = on ? c.navPillText : c.text;
        return (
          <Press
            key={slot}
            role="tab"
            aria-selected={on}
            label={`${CHAT_TAB_LABEL[t]}${pair ? "，再按一次切換中心和會後會" : ""}`}
            onPress={() => onChange(pair && on ? (value === "amg" ? "center" : "amg") : t)}
            style={{ flex: pair ? 1.25 : 1, minWidth: 0, minHeight: sz(40), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface }}
          >
            <Text variant="callout" bold lines={1} style={{ color: on ? c.textOnAccent : ink, flexShrink: 1 }}>
              {CHAT_TAB_LABEL[t]}
            </Text>
            {pair ? <Icon fixed name={t === "amg" ? "caret-up" : "caret-down"} size={12} color={on ? c.textOnAccent : c.textMuted} /> : null}
            {n && slot !== "all" ? (
              <View style={{ position: "absolute", right: -2, top: -6 }}>
                <CountPill small tone="danger" count={n} />
              </View>
            ) : null}
          </Press>
        );
      })}
    </View>
  );
}

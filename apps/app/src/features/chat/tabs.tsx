/**
 * 聊天上面那一排：全部、好友、中心、團隊、AI。一定在同一列，放不下（窄的手機、字放很大）就左右滑，字不縮。
 * 紅色數字和主選單同步：「全部」就是主選單「聊天」上的那一個（訊息＋AI助理的通知），其他各算各的；「AI」用漸層特別標出來（杜杜龍 2026-12-31）。「中心」亮著時再按一次＝會後會。
 */
import { ScrollView, View } from "react-native";
import { aiWash, useRoom, useTheme } from "@kit/theme";
import { CountPill, Icon, Press, Text } from "@kit/ui";
import { badges } from "@/shell/slots.ts";
import { CHAT_TAB_LABEL, type ChatTab } from "@shared/chat.ts";

const SHOWN = ["all", "friend", "center", "team", "ai"] as const;
type Props = {
  value: ChatTab;
  onChange: (t: ChatTab) => void;
  unread?: Partial<Record<ChatTab, number>>;
  /** 這個中心一開始就顯示「會後會」（後台設定）。 */
  amgFirst?: boolean;
  /** 挑人、總部和中心的信箱：沒有「AI」。 */
  noAi?: boolean;
  /** 右邊還有一顆「怎麼排」（總部、中心的信箱）。 */
  side?: boolean;
};
export function Tabs({ value, onChange, unread, amgFirst, noAi, side }: Props) {
  const { c, fs, sp, sz } = useTheme();
  const box = useRoom("read") - (side ? sz(48) + sp(2) : 0);
  const whole = badges.use((b) => b.chat) ?? 0;
  const slots = SHOWN.filter((x) => !(noAi && x === "ai")).map((slot) => {
    const pair = slot === "center";
    const on = value === slot || (pair && value === "amg");
    const t: ChatTab = pair ? (on ? value : amgFirst ? "amg" : "center") : slot;
    const text = CHAT_TAB_LABEL[t];
    return { slot, pair, on, t, text, need: fs(14) * text.length + (pair ? 17 : slot === "ai" ? 20 : 3), count: pair ? (unread?.center ?? 0) + (unread?.amg ?? 0) : slot === "all" && !side ? whole : (unread?.[slot] ?? 0) };
  });
  const tight = slots.reduce((n, x) => n + x.need, 0) + sp(6) * (slots.length - 1) > box;
  const row = slots.map(({ slot, pair, on, t, text, need, count }) => {
    const ai = slot === "ai";
    const ink = ai ? aiWash.ink : on ? c.textOnAccent : c.text;
    return (
      <Press
        key={slot}
        role="tab"
        aria-selected={on}
        label={`${text}${count ? `，${count} 則還沒看` : ""}${pair ? "，再按一次切換中心和會後會" : ""}`}
        onPress={() => onChange(pair && on ? (value === "amg" ? "center" : "amg") : t)}
        style={{ ...(tight ? { flexShrink: 0, paddingHorizontal: sp(12) } : { flexGrow: 1, flexShrink: 1, flexBasis: need, minWidth: 0 }), minHeight: sz(40), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.accent : ai ? aiWash.from : c.border, backgroundColor: ai ? aiWash.from : on ? c.accent : c.surface, ...(ai ? ({ backgroundImage: `linear-gradient(100deg, ${aiWash.from}, ${aiWash.to})`, ...(on ? { boxShadow: `0 0 0 2px ${c.background}, 0 0 0 4px ${aiWash.from}` } : {}) } as object) : {}) }}
      >
        {ai ? <Icon fixed name="ph-sparkle-fill" size={14} color={ink} /> : null}
        <Text variant="callout" bold lines={1} style={{ color: ink, flexShrink: 1 }}>
          {text}
        </Text>
        {pair ? <Icon fixed name={t === "amg" ? "caret-up" : "caret-down"} size={12} color={on ? c.textOnAccent : c.textMuted} /> : null}
        {count ? (
          <View style={{ position: "absolute", right: -2, top: -6 }}>
            <CountPill small tone="danger" count={count} />
          </View>
        ) : null}
      </Press>
    );
  });
  if (!tight)
    return (
      <View role="tablist" style={{ flexDirection: "row", gap: sp(6) }}>
        {row}
      </View>
    );
  // 數字比按鈕高一點點：上面留位置，才不會被捲動的框切掉。
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} role="tablist" style={{ marginTop: -8 }} contentContainerStyle={{ gap: sp(8), paddingTop: 8, paddingRight: 8 }}>
      {row}
    </ScrollView>
  );
}

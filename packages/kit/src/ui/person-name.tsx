/** 人的一行：名字＋獎銜＋中心。全站寫法一樣，不要自己拼字。 */
import { View } from "react-native";
import type { Card } from "../../../shared/src/member.ts";
import { useTheme } from "../theme/theme.tsx";
import { Avatar } from "./avatar.tsx";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type PersonLike = Pick<Card, "name"> & Partial<Pick<Card, "id" | "avatar" | "rankName" | "badge" | "center" | "code" | "registered">>;
/** 「紅寶石・中正中心」；都沒有是空字串。 */
export const personNote = (p: PersonLike): string => [p.rankName, p.center?.name].filter(Boolean).join("・");
export const personHref = (p: PersonLike): string | undefined => (p.id ? `/people/${p.code ?? p.id}` : undefined);

/** 只有字：`王示範 紅寶石・中正中心`，放不下時後面那段先縮。 */
export function PersonName({ person, variant = "body", stacked: two }: { person: PersonLike; variant?: "body" | "headline" | "callout"; /** 兩行：名字在上、獎銜中心在下。 */ stacked?: boolean }) {
  const { sp, big } = useTheme();
  const note = personNote(person);
  // 字放得很大時一行擠不下：一律上下兩段，而且可以換行。
  const stacked = two || big;
  return (
    <View style={{ flexDirection: stacked ? "column" : "row", alignItems: stacked ? "flex-start" : "baseline", gap: stacked ? 0 : sp(6), minWidth: 0, flexShrink: 1 }}>
      <Text variant={variant} bold lines={big ? 2 : 1} style={{ flexShrink: stacked ? 1 : 0, maxWidth: "100%" }}>
        {person.name}
      </Text>
      {note ? (
        <Text variant="caption" tone="muted" lines={big ? 3 : 1} style={{ flexShrink: 1, minWidth: 0 }}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}
/** 頭像＋名字一整列，按了到他的個人頁。 */
export function PersonRow({ person, size = 48, sub, right, onPress, link = true }: { person: PersonLike; size?: number; sub?: string; right?: React.ReactNode; onPress?: () => void; /** false＝按了不要去個人頁。 */ link?: boolean }) {
  const { sp, sz } = useTheme();
  const inner = (
    <>
      <Avatar name={person.name} src={person.avatar} size={size} badge={person.badge} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <PersonName person={person} stacked />
        {sub ? (
          <Text variant="caption" tone="muted" lines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
    </>
  );
  const style = { flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(64), paddingVertical: sp(6) } as const;
  const href = link && !onPress ? personHref(person) : undefined;
  const row =
    href || onPress ? (
      <Press squeeze="row" href={href} onPress={onPress} style={[style, right ? { flex: 1, minWidth: 0 } : null]}>
        {inner}
      </Press>
    ) : (
      <View style={[style, right ? { flex: 1, minWidth: 0 } : null]}>{inner}</View>
    );
  // 右邊常常放按鈕：要在這一列的外面，按鈕裡不可以再包按鈕（念給看不見的人聽會亂掉，按了也會兩個一起動）。
  return right ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      {row}
      {right}
    </View>
  ) : (
    row
  );
}

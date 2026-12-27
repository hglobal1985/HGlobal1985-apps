/** 一位會員排成一列：大頭照、名字、下面一行小字。前面可以勾選。 */
import { type ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, CheckBox, ListRow, NoNameTag, Press } from "@kit/ui";

export type Line = { id: string; name: string; noName?: true; avatar: string | null };
export function MemberLine({ m, sub, note, right, on, onPick, onPress, href, still, line = true }: { m: Line; sub?: string; note?: string; right?: ReactNode; /** 給了 onPick 才有勾選。 */ on?: boolean; onPick?: () => void; onPress?: () => void; /** 沒給就到後台他的頁。 */ href?: string; /** 只給看、不能點（外面整列都可以按的時候）。 */ still?: boolean; line?: boolean }) {
  const { sz, sp } = useTheme();
  const tagged = (
    <View style={{ alignItems: "flex-end", gap: sp(4) }}>
      <NoNameTag />
      {right}
    </View>
  );
  const row = <ListRow title={m.name} subtitle={sub} note={note} right={m.noName ? tagged : right} leading={<Avatar name={m.name} src={m.avatar} size={44} />} {...(still ? {} : onPress ? { onPress } : { href: href ?? `/admin/people/${m.id}` })} line={line && !onPick} />;
  if (!onPick) return row;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
      <Press label={`勾選 ${m.name}`} role="checkbox" aria-checked={!!on} onPress={onPick} style={{ width: sz(48), height: sz(56), alignItems: "center", justifyContent: "center" }}>
        <CheckBox on={!!on} />
      </Press>
      <View style={{ flex: 1, minWidth: 0 }}>{row}</View>
    </View>
  );
}
/** 系統配的代碼不寫出來，只寫自己的會員編號。 */
export const numberSay = (numbers: readonly string[]): string => numbers.join("、");

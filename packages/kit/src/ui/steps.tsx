/**
 * 三步以內的「怎麼做」（杜杜龍 2026-12-30）：號碼在上、字在下，橫的排一列；字放很大時改成一步一列。
 * `<Steps list={["登入", "填獎銜", "審核通過就能看"]} />`；dark＝放在深色的底上（封面的遮罩），那裡高度固定，最多兩行。
 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Text } from "./text.tsx";

export function Steps({ list, dark }: { list: readonly string[]; dark?: boolean }) {
  const { c, sp, sz, big } = useTheme();
  const ink = dark ? c.textOnAccent : c.text;
  return (
    <View role="list" style={{ alignSelf: "stretch", flexDirection: big ? "column" : "row", justifyContent: "center", gap: sp(6) }}>
      {list.map((x, i) => (
        <View key={x} role="listitem" style={{ flex: big ? undefined : 1, maxWidth: big ? undefined : sz(150), flexDirection: big ? "row" : "column", alignItems: "center", gap: sp(big ? 8 : 3) }}>
          <View style={{ width: sz(22), height: sz(22), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: c.gold }}>
            <Text variant="caption" bold fixed style={{ fontSize: sz(13), lineHeight: sz(18), color: c.goldText }}>
              {i + 1}
            </Text>
          </View>
          <Text variant="caption" bold center={!big} lines={dark ? 2 : undefined} style={{ color: ink, flexShrink: 1 }}>
            {x}
          </Text>
        </View>
      ))}
    </View>
  );
}

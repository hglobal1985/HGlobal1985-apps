/** 排行榜的一列：名次、大頭照、名字、右邊寫多少。學習時數和扭蛋連點共用。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Icon, ListRow, Text } from "@kit/ui";

type Placed = { place: number; name: string; sub: string; pic: string | null; path: string | null; me: boolean };
/** 前三名是金、銀、銅的獎章，其他的寫數字。 */
export function PlaceRow({ r, say }: { r: Placed; say: string }) {
  const { c, sz, dark } = useTheme();
  const medal = [c.gold, dark ? "#C9CED3" : "#9AA3AB", dark ? "#D49A6A" : "#B4703A"][r.place - 1]; // 規矩例外：銀牌、銅牌只有這裡用
  return (
    <ListRow
      title={r.name}
      subtitle={r.sub}
      highlight={r.me}
      href={r.path ?? undefined}
      leading={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: sz(34), alignItems: "center" }}>
            {medal ? <Icon name="ph-medal-fill" size={30} color={medal} /> : <Text bold tone="muted">{r.place}</Text>}
          </View>
          <Avatar name={r.name} src={r.pic} size={42} />
        </View>
      }
      right={
        <Text bold tone="accent">
          {say}
        </Text>
      }
    />
  );
}

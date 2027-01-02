/** 試用佈景：只有自己這支手機整套換上，到處看看；會員看到的不變（伺服器那一半在 apps/learn/src/kernel/try-skin.ts）。 */
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { goAway } from "@kit/session/old";
import { festNow } from "@kit/skin/fest.ts";
import { useTheme } from "@kit/theme";
import { Button, FormBlock, Img, Pill, Text } from "@kit/ui";
import { isTry, SKIN_LIST, type SkinId, skinName } from "@shared/festival.ts";
import { SITES } from "@shared/sites.ts";
import { skinFile } from "../../../../../../packages/skins/plain.ts";

const HERE = "/admin/festivals";
const wear = (id: string, to = HERE) => goAway(`/preview/skin/${id}?to=${encodeURIComponent(to)}`);
/** 平常自己走不到、或要特別找的地方；其他的直接到處逛就看得到。 */
const PLACES: readonly { label: string; to: string }[] = [
  { label: "短影音", to: "/" },
  { label: "首頁", to: "/home" },
  { label: "大門", to: "/gate?look=1" },
  { label: "聊天室", to: "/chat" },
  { label: "個人頁", to: "/me" },
  { label: "LINE 引導頁", to: "/admin/open-guide" },
  { label: "每週學習報告信", to: "/admin/notices" },
  { label: "網站升級中", to: "/preview/skin/down" },
];
export function TryOn() {
  const { sp } = useTheme();
  const run = festNow.use();
  const now = run && isTry(run) ? run.skin : null;
  return (
    <FormBlock title="試用佈景" say={now ? `正在試用「${skinName(now)}」` : undefined} defaultOpen>
      <Text variant="callout" tone="muted">
        整個網站換成那一款，連音樂也換。只有你這支手機看得到，一天後自動結束。
      </Text>
      {SKIN_LIST.map((x) => (
        <View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <View style={{ width: sp(84) }}>
            <Img src={skinFile(x.id, "share-card.jpg")} ratio={1200 / 630} w={168} radius={10} fallback="none" />
          </View>
          <Text bold style={{ flex: 1 }}>
            {x.name}
          </Text>
          {now === x.id ? <Pill tone="success" label="試用中" /> : null}
          <Button size="small" variant={now === x.id ? "cancel" : "secondary"} label={now === x.id ? "結束" : "試用"} onPress={() => wear(now === x.id ? "off" : x.id)} />
        </View>
      ))}
      {now ? <Look skin={now} /> : null}
    </FormBlock>
  );
}
/** 正在試用的這一款：一個一個帶去看，加上只有圖檔的那幾張。 */
function Look({ skin }: { skin: SkinId }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(12), paddingTop: sp(4) }}>
      <Text bold>帶我去看</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {PLACES.map((x) => (
          <Button key={x.to} size="small" variant="secondary" label={x.label} onPress={() => goAway(x.to)} />
        ))}
        <Button size="small" variant="secondary" label="第三方登入頁" onPress={() => openOutside(`${SITES.id}/login?skin=${skin}`)} />
      </View>
      <Text bold>桌面圖示、LINE 選單、分享圖</Text>
      <View style={{ width: sp(84) }}>
        <Img src={skinFile(skin, "icon-192.png")} ratio={1} w={168} radius={18} fallback="none" />
      </View>
      <Img src={skinFile(skin, "line-menu-bound.png")} ratio={2500 / 843} w={600} radius={12} fallback="none" />
      <Img src={skinFile(skin, "share-card.jpg")} ratio={1200 / 630} w={600} radius={12} fallback="none" />
    </View>
  );
}

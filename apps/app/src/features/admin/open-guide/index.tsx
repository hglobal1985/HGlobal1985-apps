/** 後台「LINE 引導頁」：從 LINE、臉書等 App 點連結進來，先看到的花園。只能看：三種花園、節日佈景的那一款、淺色深色、開門動畫。 */
import { View } from "react-native";
import { useStay } from "@kit/layers";
import { festNow } from "@kit/skin/fest.ts";
import { useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { SegmentTabs, Text } from "@kit/ui";
import { isTry, SKIN_LIST } from "@shared/festival.ts";
import { AdminScreen } from "../screen.tsx";
import { Garden } from "./garden";

const GARDENS = [{ key: "a", label: "綠櫻桃園" }, { key: "b", label: "紫錐花園" }, { key: "c", label: "白杭菊花海" }] as const;
/** 節日佈景期間一律是那一款，不隨機。 */
const ALL = [...GARDENS, ...SKIN_LIST.filter((x) => x.kind === "holiday").map((x) => ({ key: x.id, label: x.name }))];
const LOOKS = [{ key: "light", label: "淺色" }, { key: "dark", label: "深色" }] as const;
export default function OpenGuidePage() {
  const { c } = useTheme();
  const { height } = useVisible();
  const run = festNow.use();
  const [garden, setGarden] = useStay<string>("garden", run && isTry(run) && run.skin !== "classic" ? run.skin : "a");
  const [look, setLook] = useStay<(typeof LOOKS)[number]["key"]>("look", "light");
  return (
    <AdminScreen code="open-guide" width="read">
      <Text tone="muted">平常每次打開隨機出現三種花園的其中一種，不會跟上一次一樣；節日佈景的期間換成那一款。深淺色跟著他的手機。按「走進校園」只播動畫，不會真的打開。</Text>
      <SegmentTabs value={garden} onChange={setGarden} options={ALL} />
      <SegmentTabs value={look} onChange={setLook} options={[...LOOKS]} />
      <View style={{ alignSelf: "center", width: "100%", maxWidth: 430, height: Math.max(520, Math.min(860, height - 90)), borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: c.border }}>
        <Garden key={`${garden}${look}`} garden={garden} look={look} />
      </View>
    </AdminScreen>
  );
}

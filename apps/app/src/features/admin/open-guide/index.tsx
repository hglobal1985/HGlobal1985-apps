/** 後台「LINE 引導頁」：從 LINE、臉書等 App 點連結進來，先看到的花園。只能看：三種花園、淺色深色、開門動畫。 */
import { View } from "react-native";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { SegmentTabs, Text } from "@kit/ui";
import { AdminScreen } from "../screen.tsx";
import { Garden } from "./garden";

const GARDENS = [{ key: "a", label: "綠櫻桃園" }, { key: "b", label: "紫錐花園" }, { key: "c", label: "白杭菊花海" }] as const;
const LOOKS = [{ key: "light", label: "淺色" }, { key: "dark", label: "深色" }] as const;
export default function OpenGuidePage() {
  const { c } = useTheme();
  const { height } = useVisible();
  const [garden, setGarden] = useStay<(typeof GARDENS)[number]["key"]>("garden", "a");
  const [look, setLook] = useStay<(typeof LOOKS)[number]["key"]>("look", "light");
  return (
    <AdminScreen code="open-guide" width="read">
      <Text tone="muted">每次打開隨機出現其中一種，不會跟上一次一樣；深淺色跟著他的手機。按「走進校園」只播動畫，不會真的打開。</Text>
      <SegmentTabs value={garden} onChange={setGarden} options={[...GARDENS]} />
      <SegmentTabs value={look} onChange={setLook} options={[...LOOKS]} />
      <View style={{ alignSelf: "center", width: "100%", maxWidth: 430, height: Math.max(520, Math.min(860, height - 90)), borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: c.border }}>
        <Garden key={`${garden}${look}`} garden={garden} look={look} />
      </View>
    </AdminScreen>
  );
}

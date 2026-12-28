/** 展示：佈景的插座（現在這一款）、聲音、慶祝。 */
import { View } from "react-native";
import { feel, type Feel } from "@kit/feel";
import { SkinPart, useSkin } from "@kit/skin";
import type { CheerKind } from "@kit/skin/types.ts";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Section, Text } from "@kit/ui";
import { COVER } from "./demo.ts";

const CHEERS: [CheerKind, string][] = [["like", "按讚"], ["water", "澆水"], ["lesson", "看完一堂"], ["course", "看完整門課"], ["badge", "拿到獎章"]];
const FEELS: [Feel, string][] = [["tap", "按一下"], ["like", "讚"], ["done", "完成"], ["error", "不行"]];
export default function SkinDemo() {
  const { sp } = useTheme();
  const skin = useSkin();
  const row = { flexDirection: "row", flexWrap: "wrap", gap: sp(10) } as const;
  return (
    <>
      <Section title={`佈景：${skin.name}`} icon="color-palette" tint="purple">
        <SkinPart part="continue" title="創辦人的第一堂課" sub="第 2 堂・還有 8 分鐘" cover={COVER} progress={0.35} href="/013/2" />
        <SkinPart
          part="today"
          items={[
            { key: "a", icon: "videocam", title: "今晚直播：上台的技巧", sub: "20:00 開始", tag: { label: "直播", tone: "danger" }, href: "/013" },
            { key: "b", icon: "play-circle", title: "把昨天那一堂看完", sub: "還有 8 分鐘", href: "/013/2" },
            { key: "c", icon: "water", title: "幫小樹澆水", sub: "連續 12 天", done: true },
          ]}
        />
        <SkinPart
          part="route"
          steps={[
            { key: "1", no: 1, title: "開場：為什麼要學", sub: "8:20", progress: 1, done: true, href: "/013/1" },
            { key: "2", no: 2, title: "現在這一堂", sub: "12:05", progress: 0.35, done: false, now: true, href: "/013/2" },
            { key: "3", no: 3, title: "還不能看", progress: 0, done: false, locked: "看完上一堂就會打開" },
          ]}
        />
        <SkinPart part="profile" name="林示範" avatar={null} rankName="紅寶石" badge={null} place="寰宇中正" titles={["會長", "大學講師"]} years={7} stats={[{ label: "學習", value: "86", unit: "時" }, { label: "看完", value: "24", unit: "堂" }, { label: "連續", value: "12", unit: "天" }, { label: "訂閱者", value: "5", unit: "位" }]} buttons={[{ label: "通行證", icon: "qr-code", href: "/me/pass", main: true }, { label: "我的個人頁", icon: "person-circle-outline", href: "/me" }]} roles={["會長"]} />
        <SkinPart part="pass" title="Am-Card條碼" name="林示範" avatar={null} rankName="紅寶石" badge={null} center="中正中心" system="寰宇" kindLabel="事業經營者" code="https://learn.hglobal1985.com/" no="TW1000001" since="2015-06-01" stats={[{ label: "年資", value: "10 年" }]} secondsLeft={42} />
      </Section>
      <Section title="聲音、震動、慶祝" icon="musical-notes" tint="orange">
        <Card>
          <View style={row}>
            {FEELS.map(([k, label]) => (
              <Button key={k} size="small" variant="secondary" label={label} onPress={() => feel(k)} />
            ))}
          </View>
          <View style={row}>
            {CHEERS.map(([k, label]) => (
              <Button key={k} size="small" label={label} onPress={() => skin.cheer(k)} />
            ))}
          </View>
          <Button size="small" variant="ghost" label="文案" onPress={() => flashText(`${skin.say.hello(new Date().getHours())}`, "plain")} />
          <Text variant="caption" tone="muted">
            聲音要先碰過畫面一次才會出來（瀏覽器規定）。
          </Text>
        </Card>
      </Section>
    </>
  );
}

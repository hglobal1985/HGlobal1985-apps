/** 個人頁的自我介紹、連結、其他資料：只有他自己選了公開的。會員中心給的，晚一點才到；一樣都沒有就不占位置。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Fold, Img, Press, Text } from "@kit/ui";
import type { LinkView, PageView } from "@shared/id-api.ts";
import { idGet } from "../account/data.ts";

/** 資訊卡上已經有的，不再寫一次。 */
const ON_CARD = new Set(["rank", "education_system", "education_center", "job_title", "join_date"]);

export default function About({ id }: { id: string }) {
  const { c, sp, sz } = useTheme();
  const { data } = useApi<PageView & { links: LinkView[] }>(idGet("card/page", { id }), { fresh: 300 });
  if (!data) return null;
  const say = (key: string) => data.fields.find((f) => f.key === key)?.text;
  const motto = say("motto");
  const bio = say("bio");
  const life = data.life;
  const rest: [label: string, text: string, href?: string][] = [
    ...data.fields.filter((f) => !ON_CARD.has(f.key) && f.key !== "motto" && f.key !== "bio").map((f): [string, string] => [f.label, f.text]),
    ...(data.couple ? [["另一半", data.couple.name, `/person/${data.couple.id}`] as [string, string, string]] : []),
    ...(life?.zodiac ? [["星座", life.zodiac] as [string, string]] : []),
    ...(life?.chart ? [["生命靈數", String(life.chart.life_number)] as [string, string]] : []),
  ];
  if (!motto && !bio && !data.links.length && !rest.length) return null;
  return (
    <View style={{ gap: sp(10) }}>
      {motto ? <Text bold>「{motto}」</Text> : null}
      {bio ? <Text>{bio}</Text> : null}
      {data.links.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {data.links.map((l) => (
            <Press key={l.id} href={l.url} label={l.name} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48), paddingLeft: sp(8), paddingRight: sp(14), borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
              <View style={{ width: sz(28), height: sz(28) }}>
                <Img src={l.icon} w={28} fill fit="contain" radius={8} clear />
              </View>
              <Text variant="callout" bold>
                {l.name}
              </Text>
            </Press>
          ))}
        </View>
      ) : null}
      {rest.length ? (
        <Fold title="更多資料">
          {rest.map(([label, text, href]) => (
            <View key={label} style={{ flexDirection: "row", gap: sp(12) }}>
              <Text variant="callout" tone="muted" style={{ width: sz(110) }}>
                {label}
              </Text>
              {href ? (
                <Press href={href} label={`${text}的個人頁`} style={{ flex: 1 }}>
                  <Text variant="callout" bold tone="accent">
                    {text}
                  </Text>
                </Press>
              ) : (
                <Text variant="callout" style={{ flex: 1 }}>
                  {text}
                </Text>
              )}
            </View>
          ))}
        </Fold>
      ) : null}
    </View>
  );
}

/** 歷年課表：一年一段，點一張就回到課表那一塊看它。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, CardGrid, fromPic, Img, Press, Section, Text, useSheetDismiss } from "@kit/ui";
import type { MonthPic } from "@shared/walk/center.ts";

export default function Years({ list, now, onPick, onClose }: { list: MonthPic[]; now: string | null; onPick: (ym: string) => void; onClose: () => void }) {
  return (
    <BottomSheet title="歷年課表" subtitle={`共 ${list.length} 個月`} tall onClose={onClose}>
      <Body list={list} now={now} onPick={onPick} />
    </BottomSheet>
  );
}
function Body({ list, now, onPick }: { list: MonthPic[]; now: string | null; onPick: (ym: string) => void }) {
  const { c } = useTheme();
  const close = useSheetDismiss();
  const years = [...new Set(list.map((x) => x.ym.slice(0, 4)))];
  return (
    <>
      {years.map((y) => (
        <Section key={y} title={`${y} 年`} look="plain" gap={8}>
          <CardGrid min={92} gap={10}>
            {list
              .filter((x) => x.ym.startsWith(y))
              .map((x) => (
                <Press key={x.ym} squeeze="row" label={`${y} 年 ${Number(x.ym.slice(5))} 月課表`} onPress={() => close(() => onPick(x.ym))}>
                  <View style={{ borderRadius: 10, borderWidth: 2, borderColor: x.ym === now ? c.gold : c.border, overflow: "hidden" }}>
                    <Img {...fromPic(x.pic)} w={120} ratio={3 / 4} />
                  </View>
                  <Text variant="callout" center bold={x.ym === now}>
                    {Number(x.ym.slice(5))} 月
                  </Text>
                </Press>
              ))}
          </CardGrid>
        </Section>
      ))}
    </>
  );
}

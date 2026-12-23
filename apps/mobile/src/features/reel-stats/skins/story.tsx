/** 短影音成效・大字重點（試用中的新樣式，杜杜龍 2026-12-22 參考乙款）：先看一句結論，再看排行。 */
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconBtn, LookProvider, OwnTopBar, NavRow, T, usePal } from "@/features/skin/kit";
import { leavePage } from "@/lib/nav-trail";
import { DeskSize, useWide } from "@/features/skin/real-size";
import { ColorBars, Daily, Filters, Headline, Hours, HowCounted, Kpis, Leave, Mix, Never, NeverList, Ranking, Starts, TagRank, Tip } from "../parts";
import type { Stats } from "../use-stats";

export function StorySkin({ data }: { data: Stats }) {
  return (
    <LookProvider value="bloom">
      <OwnTopBar />
      <DeskSize>
        <Story s={data} />
      </DeskSize>
    </LookProvider>
  );
}
function Story({ s }: { s: Stats }) {
  const p = usePal();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const [never, setNever] = useState(false);
  const left = (
    <>
      <Headline s={s} size={wide ? 42 : 34} />
      <Kpis s={s} />
      <Tip s={s} />
      {wide ? null : <Ranking s={s} />}
      <ColorBars s={s} bare />
      {wide ? <><Leave s={s} /><Mix s={s} /></> : null}
    </>
  );
  const right = (
    <>
      {wide ? <Ranking s={s} /> : <Leave s={s} />}
      <Starts s={s} />
      <TagRank s={s} />
      <Hours s={s} />
      <Daily s={s} />
      {wide ? null : <Mix s={s} />}
      <Never s={s} onOpen={() => setNever(true)} />
      <HowCounted s={s} />
      <NavRow icon="color-palette-outline" title="去調整推薦" note="短影音推薦：三種身分各看到什麼" onPress={() => router.push("/admin/reels-rec")} />
    </>
  );
  return (
    <View style={{ flex: 1, backgroundColor: p.stat, overflow: "hidden" }}>
      <View style={{ paddingTop: insets.top, width: "100%", maxWidth: 1240, alignSelf: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 60, paddingLeft: 8, paddingRight: 18 }}>
          <IconBtn name="arrow-back" label="返回" color={p.statInk} onPress={() => leavePage("/settings")} />
          <T size={20} w="800" color={p.statInk} style={{ flex: 1 }}>短影音成效</T>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40, gap: 20, width: "100%", maxWidth: 1240, alignSelf: "center" }}>
        <Filters s={s} />
        {wide ? (
          <View style={{ flexDirection: "row", gap: 28, alignItems: "flex-start" }}>
            <View style={{ flex: 1, minWidth: 0, gap: 22 }}>{left}</View>
            <View style={{ flex: 1, minWidth: 0, gap: 16 }}>{right}</View>
          </View>
        ) : <>{left}{right}</>}
      </ScrollView>
      {never ? <NeverList s={s} onClose={() => setNever(false)} /> : null}
    </View>
  );
}

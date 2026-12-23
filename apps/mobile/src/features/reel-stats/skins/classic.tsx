/** 短影音成效・原本樣式：一張一張的白色卡片（新樣式壞掉或被移除時的退路，內容一樣完整）。 */
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Btn, LookProvider, SiteTopBar, usePal } from "@/features/skin/kit";
import { ColorBars, Daily, Filters, Hours, HowCounted, Kpis, Leave, Mix, Never, NeverList, Ranking, Section, Starts, TagRank, Tip } from "../parts";
import type { Stats } from "../use-stats";

export function ClassicStats({ data }: { data: Stats }) {
  return (
    <LookProvider value="classic">
      <SiteTopBar />
      <Body s={data} />
    </LookProvider>
  );
}
function Body({ s }: { s: Stats }) {
  const p = usePal();
  const [never, setNever] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, overflow: "hidden" }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" }}>
        <Filters s={s} />
        <Section title="重點數字"><Kpis s={s} /></Section>
        <Ranking s={s} />
        <Tip s={s} />
        <ColorBars s={s} />
        <Leave s={s} />
        <Starts s={s} />
        <TagRank s={s} />
        <Hours s={s} />
        <Daily s={s} />
        <Mix s={s} />
        <Never s={s} onOpen={() => setNever(true)} />
        <HowCounted s={s} />
        <Btn kind="soft" label="去調整短影音推薦" onPress={() => router.push("/admin/reels-rec")} />
      </ScrollView>
      {never ? <NeverList s={s} onClose={() => setNever(false)} /> : null}
    </View>
  );
}

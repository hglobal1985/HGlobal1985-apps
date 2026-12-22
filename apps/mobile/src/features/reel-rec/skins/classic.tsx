/** 短影音推薦・原本樣式：和其他設定頁一樣的清單與按鈕（新樣式壞掉或被移除時的退路，功能一樣完整）。 */
import { router } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { REC_WHO, type RecRow } from "@/api/client";
import { Btn, Card, Ico, LookProvider, Meter, NavRow, SiteTopBar, T, Tag, usePal } from "@/features/skin/kit";
import { deltaOf, Swatch, WhoTabs } from "../parts";
import { SayBar } from "../say";
import { Stage } from "../stage";
import type { Studio } from "../use-studio";

export function ClassicSkin({ data: s }: { data: Studio }) {
  return (
    <LookProvider value="classic">
      <SiteTopBar />
      <Stage s={s}>
        {(x) => (
          <Body s={s}>
            <WhoTabs who={s.who} onPick={s.setWho} />
            <Card>
              <T size={15}>{REC_WHO.find((w) => w.key === s.who)!.label}滑 100 支短影音，大約會看到：</T>
              {s.plans[s.who].rows.map((r) => <Row key={r.group.id} r={r} onOpen={() => x.setAdjust(r.group.id)} />)}
              <Btn small kind="soft" icon="add" label="挑標籤，自己分一組" onPress={() => x.go({ k: "pick" })} />
            </Card>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Tag label="全部平常" onPress={s.allNormal} />
              <Tag label="每一組一樣多" onPress={s.evenOut} />
              {REC_WHO.filter((w) => w.key !== s.who).map((w) => <Tag key={w.key} label={`照抄${w.short}`} onPress={() => s.copyFrom(w.key)} />)}
            </View>
            <Card>
              <NavRow icon="play-outline" title="試滑看看" note="還沒儲存也能先看會滑到什麼" onPress={() => x.go({ k: "try" })} />
              <NavRow icon="pricetags-outline" title="關鍵字" note={s.kw ? `AI 讀過 ${s.kw.done}／${s.kw.total} 支影片` : undefined} onPress={() => x.go({ k: "kw" })} />
              <NavRow icon="film-outline" title="影片標籤" onPress={() => x.go({ k: "videos" })} />
              {s.plans[s.who].blocked ? <NavRow icon="eye-off-outline" title="看不到的影片" note={`${s.plans[s.who].blocked} 支`} onPress={() => x.go({ k: "blocked", who: s.who })} /> : null}
              <NavRow icon="bar-chart-outline" title="短影音成效" onPress={() => router.push("/admin/reels-stats")} />
              <NavRow icon="time-outline" title="修改紀錄" onPress={() => x.go({ k: "log" })} />
            </Card>
          </Body>
        )}
      </Stage>
    </LookProvider>
  );
}
function Body({ s, children }: { s: Studio; children: React.ReactNode }) {
  const p = usePal();
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" }}>{children}</ScrollView>
      <View style={{ padding: 12, gap: 10, backgroundColor: p.card, borderTopWidth: 1, borderColor: p.line }}>
        <SayBar s={s} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn flex={1} kind="soft" label="還原" disabled={!s.dirty} onPress={s.discard} />
          <Btn flex={1} kind="go" label="儲存" disabled={!s.dirty} busy={s.saving} onPress={() => void s.save()} />
        </View>
      </View>
    </View>
  );
}
function Row({ r, onOpen }: { r: RecRow; onOpen: () => void }) {
  const p = usePal();
  const d = deltaOf(r);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`調整${r.group.name}，每 100 支 ${r.n} 支`} onPress={onOpen} style={({ pressed }) => [{ gap: 6 }, pressed && { opacity: 0.6 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}>
        <Swatch color={r.group.color} off={r.off} size={18} />
        <T size={16} w="700" lines={1} style={{ flex: 1, minWidth: 0 }}>{r.group.name}</T>
        <T size={14} color={d.tone === "sub" ? p.sub : p[d.tone]}>{d.text}</T>
        <T size={19} w="800" right style={{ minWidth: 34 }}>{r.n}</T>
        <Ico name="chevron-forward" size={18} color={p.faint} />
      </View>
      <Meter pct={r.n} color={r.group.color} h={8} />
    </Pressable>
  );
}

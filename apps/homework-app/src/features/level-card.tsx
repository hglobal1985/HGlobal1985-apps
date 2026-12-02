import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { LEVELS, levelIcon, levelTitle, type LevelView } from "@homework/contract";
import { useData } from "@/state/session";
import { Card, Section, T } from "@/kit";

/** 「我的」頁最上面的等級卡（杜杜龍 2026-12-02）：一直顯示等級、稱號、經驗值進度條；升級表（Lv1～Lv50，每級有專屬小圖示與稱號）預設收起，展開後在表格裡捲動。 */
export function LevelCard() {
  const { data } = useData<LevelView>("/levels");
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const { mine: m, rules: r } = data;
  const pct = Math.round(Math.min(1, m.into / Math.max(1, m.need)) * 100);
  const rows = LEVELS.map((_, i) => {
    const lv = i + 1;
    let xp = 0;
    for (let k = 1; k < lv; k += 1) xp += r.firstStep + (k - 1) * r.stepGrow;
    return { lv, xp };
  });
  return (
    <Card style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? "收起等級說明" : "展開等級說明"} accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T style={{ fontSize: 28 }}>{levelIcon(m.level)}</T>
          <T bold style={{ fontSize: 22 }}>{`Lv${m.level}`}</T>
          <T bold>{levelTitle(m.level)}</T>
          <View style={{ flex: 1 }} />
          <T muted>{open ? "收起 ▲" : "等級說明 ▼"}</T>
        </View>
        <View style={{ height: 14, borderRadius: 7, borderWidth: 2, borderColor: "#4a3a5a", backgroundColor: "#fff", overflow: "hidden" }}>
          <View style={{ width: `${pct}%`, height: "100%", backgroundColor: "#ffb347" }} />
        </View>
        <T small muted>{`經驗值 ${m.xp}・這一級 ${m.into} / ${m.need}・再 ${m.next - m.xp} 就升到 Lv${m.level + 1}`}</T>
      </Pressable>
      {open ? (
        <>
          <T small>{`等級跨所有課程累積、沒有上限。每得 1 分 ＋${r.pointXp} 經驗，每繳交 1 項作業 ＋${r.submitXp} 經驗。目前已評分 ${m.points} 分、已繳交 ${m.submitted} 項。`}</T>
          <Section title="升級表（Lv50 之後沿用 Lv50 的稱號，等級繼續往上）" />
          <View style={{ borderWidth: 2, borderColor: "#4a3a5a", borderRadius: 10, overflow: "hidden" }}>
            <Row head cells={["等級", "稱號", "累積經驗"]} />
            <ScrollView style={{ maxHeight: 190 }} nestedScrollEnabled showsVerticalScrollIndicator>
              {rows.map((x) => (
                <Row key={x.lv} on={x.lv === m.level} cells={[`${levelIcon(x.lv)} Lv${x.lv}`, levelTitle(x.lv), String(x.xp)]} />
              ))}
            </ScrollView>
          </View>
        </>
      ) : null}
    </Card>
  );
}

function Row({ cells, head, on }: { cells: string[]; head?: boolean; on?: boolean }) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: head ? "#ffe27a" : on ? "#fff2b8" : "#fffdf0", borderTopWidth: head ? 0 : 1, borderColor: "#4a3a5a33" }}>
      {cells.map((c, i) => (
        <View key={i} style={{ flex: i === 1 ? 1.3 : 1, paddingVertical: 6, paddingHorizontal: 8 }}>
          <T bold={head || on} small>{c}</T>
        </View>
      ))}
    </View>
  );
}

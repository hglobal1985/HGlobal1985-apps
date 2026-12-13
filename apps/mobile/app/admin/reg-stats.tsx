import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { RegStats } from "@/api/client";
import { canUsePage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Card, EmptyState, ErrorView, LoadingView, Screen } from "@/ui";

/**
 * 設定 › 報名人數統計（杜杜龍 2026-12-13：取代「報名與營收報表」；所有課程總覽，大量用圖表呈現）。只算人數、沒有金額。
 * 圖表一律單一色（品牌綠，數量越多越長），數字直接寫在長條旁邊；點一下長條會在上方顯示那一格的完整說明（手機沒有滑鼠移過去的提示）。
 */
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

export default function RegStatsScreen() {
  const { member } = useSession();
  const ok = canUsePage(member, "admin/reg-stats", member?.role === "admin");
  const { data, error, loading, reload } = useApi<RegStats>(ok ? "/admin/reg-stats" : null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有總部可以查看" /></Screen>;
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen header={false}>{loading ? <LoadingView /> : null}</Screen>;
  const t = data.totals;
  return (
    <Screen header={false}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        <Tile label="報名總筆數" value={t.orders} />
        <Tile label="報名人數" value={t.members} />
        <Tile label="已開通" value={t.opened} />
        <Tile label="審核中" value={t.pending} />
        <Tile label="未通過" value={t.rejected} />
        <Tile label="要審核的報名" value={t.reviewed} />
      </View>
      <Columns title="最近 12 個月的報名" note="長條＝每月報名筆數；深色那一段＝其中已開通" data={data.months.map((m) => ({ key: m.month, label: `${Number(m.month.slice(5))}月`, n: m.n, inner: m.opened, tip: `${m.month.replace("-", " 年 ")} 月：報名 ${m.n} 筆，已開通 ${m.opened} 筆` }))} />
      <Bars title="報名狀態" data={data.status.map((x) => ({ key: x.label, label: x.label, n: x.n }))} />
      <Bars title="報名方式" data={data.kinds.map((x) => ({ key: x.label, label: x.label, n: x.n }))} />
      <Bars title="各中心報名（前 30）" note="右邊括號＝不重複的人數" data={data.centers.map((x) => ({ key: x.label, label: x.label, n: x.n, extra: `（${x.members} 人）` }))} />
      <Bars title="各課程報名（前 30）" note="點一下課程名稱可以打開課程" data={data.courses.map((x) => ({ key: x.id, label: x.series && x.series !== x.title ? `${x.series} › ${x.title}` : x.title, n: x.n, extra: x.pending ? `（審核中 ${x.pending}）` : "", href: `/course/${x.id}` }))} />
      <Bars title="各系列報名" data={data.series.map((x) => ({ key: x.label, label: x.label, n: x.n }))} />
      <Columns title="星期幾報名" data={data.weekdays.map((d) => ({ key: String(d.day), label: WEEK[d.day]!, n: d.n, tip: `星期${WEEK[d.day]}：${d.n} 筆` }))} />
      <Columns title="幾點報名（台灣時間）" note="每兩小時一格" data={Array.from({ length: 12 }, (_, i) => { const n = (data.hours[i * 2]?.n ?? 0) + (data.hours[i * 2 + 1]?.n ?? 0); return { key: String(i), label: String(i * 2), n, tip: `${i * 2}:00～${i * 2 + 1}:59：${n} 筆` }; })} />
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexBasis: "30%", flexGrow: 1, minWidth: 100, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.surface, padding: space.sm, gap: 2 }}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="title" style={{ fontWeight: "800" }}>
        {value.toLocaleString()}
      </AppText>
    </View>
  );
}

type BarRow = { key: string; label: string; n: number; extra?: string; href?: string };
/** 橫條圖（分類比較）：一列一個項目，名字在上、長條與數字在下；只用一個顏色。 */
function Bars({ title, note, data }: { title: string; note?: string; data: BarRow[] }) {
  const { c } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.n));
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">{title}</AppText>
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
      {data.length ? null : <AppText tone="muted">還沒有資料</AppText>}
      {data.map((d) => {
        const body = (
          <View style={{ gap: 3 }}>
            <AppText variant="callout" numberOfLines={1} style={d.href ? { color: c.accentText, fontWeight: "700" } : undefined}>
              {d.label}
            </AppText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <View style={{ flex: 1, height: 14, justifyContent: "center" }}>
                <View style={{ width: `${Math.max(2, (d.n / max) * 100)}%`, height: 14, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: c.accent }} />
              </View>
              <AppText variant="callout" style={{ minWidth: 44, textAlign: "right", fontWeight: "700" }}>
                {d.n.toLocaleString()}
                {d.extra ? <AppText variant="caption" tone="muted">{d.extra}</AppText> : null}
              </AppText>
            </View>
          </View>
        );
        return d.href ? (
          <Pressable key={d.key} accessibilityRole="link" accessibilityLabel={`${d.label}：${d.n} 筆${d.extra ?? ""}，打開課程`} onPress={() => router.push(d.href as never)} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            {body}
          </Pressable>
        ) : (
          <View key={d.key} accessibilityLabel={`${d.label}：${d.n} 筆${d.extra ?? ""}`}>
            {body}
          </View>
        );
      })}
    </Card>
  );
}

type ColRow = { key: string; label: string; n: number; inner?: number; tip: string };
/** 直條圖（時間順序）：點一下某一條，上方顯示那一格的完整數字。 */
function Columns({ title, note, data }: { title: string; note?: string; data: ColRow[] }) {
  const { c } = useTheme();
  const [pick, setPick] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.n));
  const H = 120;
  const shown = data.find((d) => d.key === pick);
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">{title}</AppText>
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
      <AppText variant="callout" style={{ fontWeight: "700", minHeight: 22 }}>
        {shown ? shown.tip : "點一下長條看數字"}
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: H + 22, gap: 2 }}>
        {data.map((d) => {
          const h = d.n ? Math.max(3, (d.n / max) * H) : 0;
          const ih = d.inner ? Math.max(2, (d.inner / max) * H) : 0;
          const on = pick === d.key;
          return (
            <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={d.tip} onPress={() => setPick(on ? null : d.key)} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: H + 22 }}>
              <View style={{ width: "78%", height: h, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: d.inner != null ? c.accentSoft : c.accent, justifyContent: "flex-end", overflow: "hidden", borderWidth: on ? 2 : 0, borderColor: c.text }}>
                {d.inner != null && ih ? <View style={{ height: Math.min(ih, h), backgroundColor: c.accent }} /> : null}
              </View>
              <AppText variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: 11, marginTop: 2 }}>
                {d.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

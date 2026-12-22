import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, View, type ScrollViewInstance } from "react-native";
import type { OverviewRank, OverviewTile, OverviewTrend, SiteOverview } from "../../../launch/src/contract/overview";
import { canUsePage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Card, EmptyState, ErrorView, LoadingView, Screen, SegmentTabs } from "@/ui";

/**
 * 設定 › 全站統計總覽（杜杜龍 2026-12-22）：一頁看懂全站。
 * 上方選期間（今天／7／30／90 天）→ 每日趨勢（上方膠囊切換看哪一項，點長條看那天的數字）→ 三組數字卡（內容／會員與使用／互動，
 * 點有趨勢的卡會切到那一項趨勢並捲回上面）→ 開站時段 → 各種排行（點課程可以打開）。
 * 圖表一律單一品牌綠、一次只畫一項（不做兩條刻度的混合圖）；手機沒有滑鼠移過去，所以一律「點一下看數字」。
 */
const PERIODS = [
  { key: "1", label: "今天" },
  { key: "7", label: "7 天" },
  { key: "30", label: "30 天" },
  { key: "90", label: "90 天" },
] as const;
type PeriodKey = (typeof PERIODS)[number]["key"];
const GROUPS: { key: OverviewTile["group"]; title: string }[] = [
  { key: "content", title: "課程與內容" },
  { key: "members", title: "會員與使用" },
  { key: "engage", title: "觀看與互動" },
];
const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 1 }));

export default function OverviewScreen() {
  const { member } = useSession();
  const ok = canUsePage(member, "admin/overview", !!member?.canViewStats);
  const [period, setPeriod] = useState<PeriodKey>("30");
  const [trendKey, setTrendKey] = useState("members");
  const [tileKey, setTileKey] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance | null>(null);
  const { data, error, loading, reload } = useApi<SiteOverview>(ok ? `/admin/overview?days=${period}` : null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="沒有查看統計分析的權限" /></Screen>;
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  const trend = data?.trends.find((t) => t.key === trendKey) ?? data?.trends[0];
  return (
    <Screen header={false} scrollerRef={scroll}>
      <SegmentTabs options={PERIODS.map((p) => ({ key: p.key, label: p.label }))} value={period} onChange={setPeriod} />
      {!data ? (
        loading ? <LoadingView /> : null
      ) : (
        <>
          <AppText variant="caption" tone="muted">
            {`統計到 ${new Date(data.generatedAt).toLocaleString("zh-TW", { hour12: false })}・「＋」＝${data.days === 1 ? "今天" : `近 ${data.days} 天`}新增・杜杜龍本人的操作不列入`}
          </AppText>
          {trend ? <TrendCard trends={data.trends} trend={trend} onPick={(k) => (setTrendKey(k), setTileKey(null))} days={data.days} /> : null}
          {GROUPS.map((g) => (
            <View key={g.key} style={{ gap: space.sm }}>
              <AppText variant="headline">{g.title}</AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {data.tiles
                  .filter((t) => t.group === g.key)
                  .map((t) => (
                    <Tile
                      key={t.key}
                      t={t}
                      on={t.key === tileKey && t.trend === trend?.key}
                      onPress={t.trend ? () => (setTrendKey(t.trend!), setTileKey(t.key), scroll.current?.scrollTo({ y: 0, animated: true })) : undefined}
                    />
                  ))}
              </View>
            </View>
          ))}
          <Columns
            title="幾點開站（台灣時間）"
            note={data.days === 1 ? "今天的開站次數，每小時一格" : `近 ${data.days} 天合計的開站次數，每小時一格`}
            axis={["0 點", "6", "12", "18", "23 點"]}
            data={data.hours.map((n, h) => ({ key: String(h), n, tip: `${h}:00～${h}:59：開站 ${n.toLocaleString()} 次` }))}
          />
          {data.ranks.map((r) => (
            <Bars key={r.key} rank={r} />
          ))}
        </>
      )}
    </Screen>
  );
}

function Tile({ t, on, onPress }: { t: OverviewTile; on: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  const body = (
    <>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {t.label}
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, flexWrap: "wrap" }}>
        <AppText variant="title" style={{ fontWeight: "800" }}>
          {fmt(t.value)}
        </AppText>
        {t.unit ? <AppText variant="caption" tone="muted">{t.unit}</AppText> : null}
        {t.added ? (
          <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }}>
            {`＋${fmt(t.added)}`}
          </AppText>
        ) : null}
      </View>
      {t.sub ? (
        <AppText variant="caption" tone="muted" numberOfLines={2} style={{ fontSize: 11 }}>
          {t.sub}
        </AppText>
      ) : null}
    </>
  );
  const box = { flexBasis: "46%" as const, flexGrow: 1, minWidth: 140, minHeight: 92, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.border, borderRadius: radius.md, backgroundColor: c.surface, padding: space.sm, gap: 2 };
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t.label} ${t.value}${t.unit ?? ""}，看每日趨勢`} onPress={onPress} style={({ pressed }) => [box, pressed && { opacity: 0.6 }]}>
      {body}
    </Pressable>
  ) : (
    <View style={box} accessibilityLabel={`${t.label} ${t.value}${t.unit ?? ""}`}>
      {body}
    </View>
  );
}

/** 每日趨勢：上方膠囊選一項（一次只畫一項），點長條在上方顯示那天的數字；沒點時顯示期間合計、平均、最高。 */
function TrendCard({ trends, trend, onPick, days }: { trends: OverviewTrend[]; trend: OverviewTrend; onPick: (k: string) => void; days: number }) {
  const { c } = useTheme();
  const total = trend.points.reduce((s, p) => s + p.n, 0);
  const best = trend.points.reduce((a, p) => (p.n > a.n ? p : a), trend.points[0] ?? { day: "", n: 0 });
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">每日趨勢</AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {trends.map((t) => {
          const on = t.key === trend.key;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onPick(t.key)}
              style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: "center", borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}
            >
              <AppText variant="callout" style={{ fontWeight: on ? "800" : "500", color: on ? c.accentText : c.text }}>
                {t.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {trend.note ? <AppText variant="caption" tone="muted">{trend.note}</AppText> : null}
      <Columns
        bare
        summary={days === 1 ? `今天 ${fmt(total)} ${trend.unit}` : `合計 ${fmt(total)} ${trend.unit}・每天平均 ${fmt(Math.round((total / Math.max(1, days)) * 10) / 10)}・最高 ${best.n ? `${md(best.day)} ${fmt(best.n)}` : "0"}`}
        axis={axisDays(trend.points.map((p) => p.day))}
        data={trend.points.map((p) => ({ key: p.day, n: p.n, tip: `${p.day.replace(/-/g, "/")}：${trend.label} ${fmt(p.n)} ${trend.unit}` }))}
      />
    </Card>
  );
}

type ColRow = { key: string; n: number; tip: string };
/** 橫軸日期：只標頭、中間、尾三個（窄長條放不下每天的日期）。 */
const axisDays = (days: string[]) => (days.length <= 1 ? days.map(md) : days.length <= 7 ? days.map(md) : [days[0]!, days[Math.floor((days.length - 1) / 2)]!, days[days.length - 1]!].map(md));
/** 直條圖（時間順序）：點一下某一條，上方顯示那一格的完整數字；再點一次取消。 */
function Columns({ title, note, data, bare, summary, axis }: { title?: string; note?: string; data: ColRow[]; bare?: boolean; summary?: string; axis: string[] }) {
  const { c } = useTheme();
  const [pick, setPick] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.n));
  const H = 130;
  const shown = data.find((d) => d.key === pick);
  const body = (
    <>
      {title ? <AppText variant="headline">{title}</AppText> : null}
      {note ? <AppText variant="caption" tone="muted">{note}</AppText> : null}
      <AppText variant="callout" style={{ fontWeight: "700", minHeight: 22 }}>
        {shown ? shown.tip : summary ?? "點一下長條看數字"}
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: H + 4, gap: data.length > 40 ? 1 : 2 }}>
        {data.map((d) => {
          const h = d.n ? Math.max(3, (d.n / max) * H) : 0;
          const on = pick === d.key;
          return (
            <Pressable key={d.key} accessibilityRole="button" accessibilityLabel={d.tip} onPress={() => setPick(on ? null : d.key)} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: H + 4 }}>
              <View style={{ width: "86%", minWidth: 2, height: h, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: on ? c.text : c.accent }} />
              <View style={{ height: 1, alignSelf: "stretch", backgroundColor: c.border }} />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: axis.length === 1 ? "center" : "space-between" }}>
        {axis.map((a, i) => (
          <AppText key={i} variant="caption" tone="muted" style={{ fontSize: 11 }}>
            {a}
          </AppText>
        ))}
      </View>
    </>
  );
  return bare ? <View style={{ gap: space.xs }}>{body}</View> : <Card style={{ gap: space.sm }}>{body}</Card>;
}

/** 橫條排行：名字在上、長條與數字在下；只用一個顏色；有網址的點了打開。 */
function Bars({ rank }: { rank: OverviewRank }) {
  const { c } = useTheme();
  const max = Math.max(1, ...rank.bars.map((d) => d.n));
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">{rank.title}</AppText>
      {rank.note ? <AppText variant="caption" tone="muted">{rank.note}</AppText> : null}
      {rank.bars.length ? null : <AppText tone="muted">這段期間還沒有資料</AppText>}
      {rank.bars.map((d, i) => {
        const body = (
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
              <AppText variant="callout" numberOfLines={1} style={[{ flex: 1 }, d.href ? { color: c.accentText, fontWeight: "700" } : null]}>
                {`${i + 1}. ${d.label}`}
              </AppText>
              <AppText variant="callout" style={{ fontWeight: "800" }}>
                {`${fmt(d.n)} ${rank.unit}`}
              </AppText>
            </View>
            <View style={{ height: 12, borderRadius: 4, backgroundColor: c.accentSoft, overflow: "hidden" }}>
              <View style={{ width: `${Math.max(2, (d.n / max) * 100)}%`, height: 12, borderRadius: 4, backgroundColor: c.accent }} />
            </View>
            {d.extra ? (
              <AppText variant="caption" tone="muted" style={{ fontSize: 11 }}>
                {d.extra.replace(/^（|）$/g, "")}
              </AppText>
            ) : null}
          </View>
        );
        return d.href ? (
          <Pressable key={d.key} accessibilityRole="link" accessibilityLabel={`${d.label}：${d.n} ${rank.unit}，打開課程`} onPress={() => router.push(d.href as never)} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            {body}
          </Pressable>
        ) : (
          <View key={d.key} accessibilityLabel={`${d.label}：${d.n} ${rank.unit}${d.extra ?? ""}`}>
            {body}
          </View>
        );
      })}
    </Card>
  );
}

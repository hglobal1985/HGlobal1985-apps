import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { resolveUrl, UNCATEGORIZED, type CourseSummary, type SeriesArt } from "@/api/client";
import { CoverSheet } from "@/features/admin-parts";
import { useSeriesSettings } from "@/features/courses/series-settings";
import { canUseSuperPage } from "@/features/perm/access";
import { useThumb } from "@/lib/thumb";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, ErrorView, Icon, LoadingView, Screen, SegmentTabs, ThumbFallback } from "@/ui";
import { SafeImage as Image } from "@/ui/safe-image";

type Row = { series: string; title: string; count: number; cover: string; hiddenInAll: boolean };
type Filter = "all" | "solo";

/**
 * 設定 › 系列卡（超級管理員，杜杜龍 2026-12-11）：列出所有系列卡。
 * 原因：系列只有一張卡時，首頁點系列卡會直接進那張卡，進不去系列頁管理封面等設定（例：美力之星）。
 * 這裡每一列：點一下＝打開系列頁（超級管理員不會被略過，按右上角「編輯」管理標題、主辦單位、排序…）；「封面」鈕＝直接打開共用封面面板（CoverSheet）。
 */
export default function SeriesCardsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/series-cards");
  const thumb = useThumb();
  const settings = useSeriesSettings();
  const pub = useApi<CourseSummary[]>(can ? "/courses" : null);
  const adm = useApi<CourseSummary[]>(can ? "/admin/courses" : null);
  const art = useApi<SeriesArt[]>(can ? "/series-art" : null);
  const [filter, setFilter] = useState<Filter>("all");
  const [cover, setCover] = useState<Row | null>(null);
  const rows = useMemo<Row[]>(() => {
    const byId = new Map<string, CourseSummary>();
    for (const x of [...(pub.data ?? []), ...(adm.data ?? [])]) if (x.series && x.series !== UNCATEGORIZED) byId.set(x.id, x);
    const groups = new Map<string, CourseSummary[]>();
    for (const x of byId.values()) groups.set(x.series, [...(groups.get(x.series) ?? []), x]);
    const artOf = new Map((art.data ?? []).map((a) => [a.series, a]));
    return [...groups.entries()]
      .map(([series, items]) => {
        const a = artOf.get(series);
        const first = items.find((x) => x.coverUrl || x.edmUrl);
        return { series, title: settings.titleOf(series), count: items.length, cover: a?.coverUrl || a?.edmUrl || first?.coverUrl || first?.edmUrl || "", hiddenInAll: !settings.showInAll(series) };
      })
      .sort((a, b) => a.title.localeCompare(b.title, "zh-Hant"));
  }, [pub.data, adm.data, art.data, settings]);
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以管理系列卡" />
      </Screen>
    );
  if ((pub.loading && !pub.data) || (adm.loading && !adm.data)) return <LoadingView />;
  if (pub.error || !pub.data) return <ErrorView message={pub.error ?? "讀取失敗"} onRetry={pub.reload} />;
  const solo = rows.filter((r) => r.count === 1).length;
  const shown = filter === "solo" ? rows.filter((r) => r.count === 1) : rows;
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        點一列打開系列頁，按右上角「編輯」管理標題、主辦單位、排序、公告；按「封面」直接改 EDM 封面圖與輪播相簿。只有一張卡的系列，首頁會直接打開那張卡，要從這裡進來管理。
      </AppText>
      <SegmentTabs options={[{ key: "all" as const, label: `全部（${rows.length}）` }, { key: "solo" as const, label: `只有一張卡（${solo}）` }]} value={filter} onChange={setFilter} />
      {shown.length ? (
        <View style={{ gap: space.sm }}>
          {shown.map((r) => (
            <View key={r.series} style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`打開「${r.title}」系列頁`} onPress={() => router.push(`/series/${encodeURIComponent(r.series)}`)} style={styles.main}>
                <View style={[styles.thumb, { backgroundColor: c.surfaceMuted }]}>{r.cover ? <Image source={{ uri: thumb(resolveUrl(r.cover), 120) }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <ThumbFallback size={40} />}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="headline" numberOfLines={2}>{r.title}</AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>{`${r.count} 張卡${r.title !== r.series ? `・識別名稱：${r.series}` : ""}${r.hiddenInAll ? "・不顯示在所有系列" : ""}`}</AppText>
                </View>
                <Icon name="chevron-forward" size={20} color={c.textMuted} />
              </Pressable>
              <Button variant="secondary" icon="images-outline" label="封面" onPress={() => setCover(r)} />
            </View>
          ))}
        </View>
      ) : (
        <EmptyState icon="albums-outline" title="沒有符合的系列" />
      )}
      {cover ? <CoverSheet kind="series" series={cover.series} title={cover.title} onClose={() => setCover(null)} onChanged={art.reload} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.sm, borderRadius: radius.md, borderWidth: 1 },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 64 },
  thumb: { width: 96, height: 54, borderRadius: radius.sm, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});

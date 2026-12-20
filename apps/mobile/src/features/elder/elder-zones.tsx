import { CrownIcon } from "@/ui/crown-icon";
import { AmwayIcon, ESpringIcon } from "@/ui/brand-icons";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ALBUM_ZONE_NAME, RECIPE_ZONE_NAME } from "@/lib/album-open";
import { centerKeyOf } from "@/features/format";
import { groupBySeries, orderGroups, seriesOrdered, sortCourses } from "@/features/courses/sort";
import { useSeriesSettings } from "@/features/courses/series-settings";
import { elderTextScale } from "@/lib/elder-mode";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { UI_SCALE } from "@/theme/ui-scale";
import type { CenterArt, CourseSummary } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText } from "@/ui";
import { cardInCenter, isHqCenter } from "@/features/courses/center-list-ids";

/**
 * 至尊模式「課程」頁的四大分類（杜杜龍 2026-11-24，選定 D 款：一欄四張大卡）。
 * 分類與超派模式課程頁的四個區塊一致、順序一致：寰宇課程活動、寰宇教育中心、安麗官方資源、安麗品牌館。
 * 歸類：教育中心＝centerCourse；其餘看課程的 zone（hglobal／amway_material／amway_brand）。
 * 顏色與 courses-view.tsx 的 ZONE_PALETTE 相同（綠、紅、黃、藍）；改那邊的顏色這裡要一起改。
 */
export type ElderZone = "hglobal" | "centers" | "amway_material" | "amway_brand" | "album" | "recipe" | "homework" | "success";

export type ElderZoneDef = { id: ElderZone; label: string; icon: "library" | "business" | "folder-open" | "pricetag" | "images" | "clipboard" | "crown" | "restaurant"; unit: string };
export const ELDER_ZONES: ElderZoneDef[] = [
  { id: "hglobal", label: "寰宇課程活動", icon: "library", unit: "項教材" },
  { id: "centers", label: "寰宇教育中心", icon: "business", unit: "項教材" },
  { id: "amway_material", label: "安麗官方資源", icon: "folder-open", unit: "項教材" },
  { id: "amway_brand", label: "安麗品牌館", icon: "pricetag", unit: "項教材" },
];

/** 第五大分類「相簿」（杜杜龍 2026-11-25）：不是課程分類，點開前往 /albums；數量＝全站相簿照片數。 */
export const ELDER_ALBUM_ZONE: ElderZoneDef = { id: "album", label: ALBUM_ZONE_NAME, icon: "images", unit: "張照片" };

/** 「皇后鍋食譜」（杜杜龍 2026-12-20 從相簿搬出的獨立專區）：點開前往 /recipes；數量＝已發佈的食譜數。 */
export const ELDER_RECIPE_ZONE: ElderZoneDef = { id: "recipe", label: RECIPE_ZONE_NAME, icon: "restaurant", unit: "道食譜" };

/** 相簿下方的「繳作業」連結卡（杜杜龍 2026-12-02）：不是課程分類，點了開新視窗到寰宇繳作業系統；沒有數量，副標寫「在新視窗開啟」。 */
export const ELDER_HOMEWORK_ZONE: ElderZoneDef = { id: "homework", label: "繳作業", icon: "clipboard", unit: "" };

/** 我的上台（杜杜龍 2026-12-06）：曾擔任分享者的人，至尊首頁最上面的金黃色皇冠卡；點開是他分享過的課程（每門課各一列、同系列不合併）。顏色與超派模式 success-path.tsx 的 GOLD 同色。 */
export const ELDER_SUCCESS_ZONE: ElderZoneDef = { id: "success", label: "我的上台", icon: "crown", unit: "項教材" }; // 數量＝自己上台的教材堂數（杜杜龍 2026-12-10，原本是門課）

const PALETTE: Record<ElderZone, Record<"light" | "dark", { bg: string; fg: string } | null>> = {
  hglobal: { light: null, dark: null }, // 用主題的淡綠
  success: { light: { bg: "#FFF1C2", fg: "#C9A227" }, dark: { bg: "#3E3210", fg: "#C9A227" } },
  centers: { light: { bg: "#FCE1DE", fg: "#C62B2B" }, dark: { bg: "#3B1B19", fg: "#D4524F" } },
  amway_material: { light: { bg: "#EBDDF7", fg: "#7B3FBF" }, dark: { bg: "#2C1E3D", fg: "#A476D8" } },
  amway_brand: { light: { bg: "#D6EEF8", fg: "#0E7FB8" }, dark: { bg: "#15283D", fg: "#3F9BCB" } },
  album: { light: { bg: "#FFE9CC", fg: "#E07B00" }, dark: { bg: "#3A2A12", fg: "#D48A2A" } },
  recipe: { light: { bg: "#D9F2EE", fg: "#0F8A7A" }, dark: { bg: "#12302C", fg: "#3DB3A2" } }, // 與 courses-view.tsx 的 ZONE_PALETTE.recipe 同色
  homework: { light: { bg: "#F1F2F4", fg: "#8A929C" }, dark: { bg: "#2B2F36", fg: "#9AA1AB" } }, // 繳作業連結：統一灰色，與 courses-view.tsx 的 ZONE_PALETTE.homework 同色
};

export function useZoneLook(zone: ElderZone) {
  const { c, scheme } = useTheme();
  const p = PALETTE[zone][scheme];
  return { bg: p?.bg ?? (scheme === "light" ? "#E4EFE6" : c.accentSoft), fg: p?.fg ?? (scheme === "light" ? "#2E8B4A" : "#3A9455") }; // 寰宇課程活動：淺色提亮的綠（杜杜龍 2026-12-06），深色用主題色
}

/** 標題強制單行、依容器寬度與字數自動縮字（杜杜龍 2026-11-24）：畫字時會再乘「平板倍數 × 至尊倍數」，所以在放大前的尺寸上算。 */
function FitTitle({ text, color }: { text: string; color: string }) {
  const [w, setW] = useState(0);
  const k = UI_SCALE * elderTextScale();
  const size = w ? Math.max(10, Math.min(24, Math.floor(w / k / ([...text].length * 1.05)))) : 20;
  return (
    <View style={{ flex: 1, minWidth: 0 }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      <AppText numberOfLines={1} style={{ color, fontWeight: "900", fontSize: size, lineHeight: Math.round(size * 1.3) }}>
        {text}
      </AppText>
    </View>
  );
}

/** 一欄四張大卡之一：圖示、名稱、數量、箭頭；整張可點。 */
export function ElderZoneCard({ zone, count, onPress, sub }: { zone: ElderZoneDef; count: number; onPress: () => void; /** 取代「數量＋單位」的副標（外部連結用）。 */ sub?: string; /** 外部連結（目前畫面沒有依它變化，保留給呼叫端標記用）。 */ external?: boolean }) {
  const look = useZoneLook(zone.id);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={sub ? `${zone.label}，${sub}` : `${zone.label}，${count} ${zone.unit}`} onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: space.md, borderRadius: 20, padding: space.lg, backgroundColor: look.bg, opacity: pressed ? 0.85 : 1 }]}>
      {zone.icon === "crown" ? <CrownIcon size={36} color={look.fg} /> : zone.id === "amway_material" ? <AmwayIcon size={36} color={look.fg} /> : zone.id === "amway_brand" ? <ESpringIcon size={36} color={look.fg} /> : <Ionicons name={zone.icon} size={36} color={look.fg} {...({ uiOnly: true } as object)} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <FitTitle text={zone.label} color={look.fg} />
        <AppText variant="callout" style={{ color: look.fg, fontWeight: "700" }}>
          {sub ?? `${count} ${zone.unit}`}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={30} color={look.fg} {...({ uiOnly: true } as object)} />
    </Pressable>
  );
}

/** 進入某一區之後的標題列：返回鍵＋分類名稱（同色帶）。 */
export function ElderZoneHeader({ zone, sub, onBack, right }: { zone: ElderZoneDef; /** 再往下一層（系列／中心）的名稱。 */ sub?: string; onBack: () => void; /** 標題區右上角（中心卡、系列頁的「邀請」鈕，杜杜龍 2026-11-24）。 */ right?: ReactNode }) {
  const look = useZoneLook(zone.id);
  const bar = (
    <Pressable accessibilityRole="button" accessibilityLabel={`返回，${zone.label}`} onPress={onBack} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, borderRadius: 20, padding: space.md, backgroundColor: right ? undefined : look.bg }}>
      <Ionicons name="chevron-back" size={30} color={look.fg} {...({ uiOnly: true } as object)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <FitTitle text={zone.label} color={look.fg} />
        {sub ? (
          <AppText variant="headline" numberOfLines={2} style={{ color: look.fg, fontWeight: "800" }}>
            {sub}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
  if (!right) return bar;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, borderRadius: 20, paddingRight: space.sm, backgroundColor: look.bg }}>
      {bar}
      {right}
    </View>
  );
}

/**
 * 分類裡面的項目，內容與排序跟超派模式課程頁完全一致（杜杜龍 2026-11-24 回報：除了安麗品牌館，其餘三區點進去的內容不一致）：
 * - 寰宇課程活動／安麗官方資源／安麗品牌館＝「系列」小卡（同系列合成一張，沒有系列的課自己一張；沿用 groupBySeries、系列顯示設定、手動排序）。
 * - 寰宇教育中心＝各「中心」（依教材總數多到少，「安麗公司」不列）。
 * 每個項目的數字＝教材總數（materialCount 加總）。點系列／中心再往下一層列出裡面的課程（只有一門課就直接進課程頁）。
 */
export type ZoneItem = { key: string; title: string; count: number; rep: CourseSummary; series?: boolean; /** 中心列：中心封面圖。 */ coverUrl?: string | null; /** 往下一層要列的課程；undefined＝直接進 rep 這門課。 */ children?: CourseSummary[] };

const norm = (v: string) => v.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const HIDDEN_CENTERS = new Set(["安麗公司"].map(norm));

export function useZoneItems(all: CourseSummary[]): (zone: ElderZone) => ZoneItem[] {
  const { member } = useSession();
  const { config } = useUiConfig();
  const settings = useSeriesSettings();
  const centers = useApi<string[]>("/centers");
  const art = useApi<CenterArt[]>("/center-art");
  return useMemo(() => {
    const sorted = sortCourses(all, member, config.sortGroups);
    const pool = sorted.filter((x) => !x.centerCourse || !!x.series?.trim());
    const shown = groupBySeries(pool, pool).filter((g) => (!g.nearest.series || settings.listed(g.nearest.series)) && (settings.admin || g.sessions.some((x) => !x.seriesHidden)));
    const groups = orderGroups(shown, config.seriesOrder ?? []);
    const sum = (xs: CourseSummary[]) => xs.reduce((n, x) => n + x.materialCount, 0);
    const seriesItems = (zone: ElderZone): ZoneItem[] =>
      groups
        .filter((g) => g.nearest.zone === zone)
        .map((g) => {
          const cards = g.sessions.filter((x) => !x.seriesHidden);
          const sessions = cards.length ? cards : g.sessions;
          const rep = sessions.includes(g.nearest) ? g.nearest : sessions[0]!;
          const inSeries = !!rep.series && sessions.length >= 2;
          return { key: g.key, title: inSeries ? settings.titleOf(rep.series) : rep.title, count: sum(sessions), rep, series: inSeries, children: inSeries ? seriesOrdered(sessions) : undefined }; // 系列裡的梯次排序與超派（系列選單／系列頁）同一個 seriesOrdered（杜杜龍 2026-11-25：銅章會議最新在上）
        });
    const centerItems = (): ZoneItem[] =>
      (centers.data ?? [])
        .filter((name) => !HIDDEN_CENTERS.has(norm(name)))
        .map((name) => {
          const mine = sorted.filter((x) => x.hasMaterial && (x.centerCourse || isHqCenter(name)) && cardInCenter(x, name, norm)); // 「寰宇總部」中心卡＝指導或主辦是寰宇總部的卡（杜杜龍 2026-12-09） // 有勾指導單位的卡不在中心頁出現（杜杜龍 2026-12-08）
          return { name, mine };
        })
        .filter((x) => x.mine.length)
        .map((x) => {
          const a = art.data?.find((v) => v.centerKey === centerKeyOf(x.name) || v.center === x.name);
          return { key: `center:${x.name}`, title: x.name, count: sum(x.mine), rep: x.mine[0]!, children: x.mine, coverUrl: a ? a.coverUrl ?? a.edmUrl : null };
        })
        .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, "zh-Hant"));
    return (zone: ElderZone) => (zone === "centers" ? centerItems() : seriesItems(zone));
  }, [all, member, config.sortGroups, config.seriesOrder, settings, centers.data, art.data]);
}

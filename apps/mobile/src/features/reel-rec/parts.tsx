/** 短影音推薦後台的共用小零件（杜杜龍 2026-12-22）：百格盤、色塊、一列一色、縮圖、身分切換。 */
import { memo } from "react";
import { Platform, Pressable, View } from "react-native";
import { REC_WHO, resolveUrl, type RecGroup, type RecPlan, type RecRow, type RecWho } from "@/api/client";
import { Ico, T, useLook, usePal, useShape, type IconName } from "@/features/skin/kit";
import { useThumb } from "@/lib/thumb";
import { SafeImage } from "@/ui/safe-image";

/** 一色的小色塊；不出現＝斜線。 */
export function Swatch({ color, off, size = 24 }: { color: string; off?: boolean; size?: number }) {
  const p = usePal();
  const stripes = Platform.OS === "web" ? ({ backgroundImage: `repeating-linear-gradient(45deg, ${color} 0 3px, ${p.card} 3px 6px)` } as object) : { borderWidth: 3, borderColor: color };
  return <View style={[{ width: size, height: size, borderRadius: size * 0.28 }, off ? stripes : { backgroundColor: color }]} />;
}

/** 100 格：一格＝一支影片。focus＝正在調的那一色，其他變淡。 */
export const Grid = memo(function Grid({ plan, focus, onPick, gap = 5 }: { plan: RecPlan; focus?: string | null; onPick?: (id: string) => void; gap?: number }) {
  const { cell } = useShape();
  const cells = plan.rows.flatMap((r) => Array.from({ length: r.n }, () => r.group));
  return (
    <View style={{ gap }} accessibilityLabel={`滑 100 支會看到：${plan.rows.filter((r) => r.n).map((r) => `${r.group.name} ${r.n} 支`).join("、")}`}>
      {Array.from({ length: 10 }, (_, y) => (
        <View key={y} style={{ flexDirection: "row", gap }}>
          {Array.from({ length: 10 }, (_, x) => {
            const g = cells[y * 10 + x];
            return <Pressable key={x} accessible={false} tabIndex={-1} disabled={!g || !onPick} onPress={() => g && onPick?.(g.id)} style={{ flex: 1, aspectRatio: 1, borderRadius: cell, backgroundColor: g?.color ?? "transparent", opacity: focus && g?.id !== focus ? 0.18 : 1 }} />;
          })}
        </View>
      ))}
    </View>
  );
});

export function deltaOf(r: RecRow): { text: string; tone: "bad" | "good" | "sub" } {
  if (r.off) return { text: "不出現", tone: "bad" };
  const d = r.n - r.base;
  return d > 0 ? { text: `多 ${d} 支`, tone: "good" } : d < 0 ? { text: `少 ${-d} 支`, tone: "bad" } : { text: "平常", tone: "sub" };
}
/** 一列一色：色塊、名稱、比平常多或少、每 100 支幾支。 */
export function GroupRow({ row, onPress, small }: { row: RecRow; onPress: () => void; small?: boolean }) {
  const p = usePal();
  const d = deltaOf(row);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${row.group.name}，每 100 支 ${row.n} 支，${d.text}`} onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: small ? 9 : 12, minHeight: small ? 48 : 60, borderBottomWidth: 1, borderColor: p.line }, pressed && { opacity: 0.6 }]}>
      <Swatch color={row.group.color} off={row.off} size={small ? 18 : 24} />
      <T size={small ? 15 : 18} w="700" lines={1} style={{ flex: 1, minWidth: 0 }}>
        {row.group.name}
      </T>
      <T size={small ? 13 : 15} w="600" color={d.tone === "sub" ? p.sub : p[d.tone]}>
        {d.text}
      </T>
      <T size={small ? 18 : 24} w="800" right style={{ minWidth: small ? 28 : 38 }}>
        {row.n}
      </T>
      <Ico name="chevron-forward" size={small ? 15 : 18} color={p.faint} />
    </Pressable>
  );
}

/** 三種身分切換（選到的那一顆寫全名、比較寬）。 */
/** 圖示名稱要寫在 App 這邊：打包時只保留 App 原始碼裡出現過的圖示。 */
export const WHO_ICON: Record<RecWho, IconName> = { non: "person", con: "basket", biz: "briefcase" };
export function WhoTabs({ who, onPick }: { who: RecWho; onPick: (w: RecWho) => void }) {
  const p = usePal();
  const { btn } = useShape();
  const classic = useLook() === "classic";
  return (
    <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="tablist">
      {REC_WHO.map((w) => {
        const on = w.key === who;
        const fg = on ? p.onInk : p.ink;
        return (
          <Pressable key={w.key} accessibilityRole="tab" accessibilityLabel={w.label} aria-selected={on} onPress={() => onPick(w.key)} style={{ flexGrow: on ? 1.5 : 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: 54, borderRadius: btn, backgroundColor: on ? (classic ? p.go : p.ink) : p.soft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 8 }}>
            {on ? <Ico name={WHO_ICON[w.key]} size={18} color={classic ? p.onGo : fg} /> : null}
            <T size={16} w="700" color={on && classic ? p.onGo : fg} lines={1} style={{ flexShrink: 1 }}>
              {w.short}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 影片縮圖（16:9）；左邊一條色＝算哪一色。 */
export function Thumb({ p: url, w = 104, color }: { p: string | null; w?: number; color?: string }) {
  const p = usePal();
  const thumb = useThumb();
  return (
    <View style={{ width: w, height: Math.round((w * 9) / 16), borderRadius: 10, overflow: "hidden", backgroundColor: p.soft }}>
      {url ? <SafeImage source={{ uri: thumb(resolveUrl(url), w) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : null}
      {color ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: color }} /> : null}
    </View>
  );
}
/** 一支影片一列。 */
export function VideoRow({ v, group, note, no, onPress, right, bare }: { v: { t: string; c: string; p: string | null }; group?: Pick<RecGroup, "name" | "color">; note?: string; no?: number; onPress?: () => void; right?: React.ReactNode; /** 不畫底線（外面自己畫）。 */ bare?: boolean }) {
  const p = usePal();
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={v.t} disabled={!onPress} onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: bare ? 0 : 1, borderColor: p.line }, pressed && { opacity: 0.6 }]}>
      {no !== undefined ? (
        <T size={16} w="700" color={p.faint} center style={{ width: 26 }}>
          {no}
        </T>
      ) : null}
      <Thumb p={v.p} color={group?.color} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} w="700" lines={2}>
          {v.t}
        </T>
        <T size={14} color={p.sub} lines={1}>
          {note ?? (group ? `${group.name}・${v.c}` : v.c)}
        </T>
      </View>
      {right}
    </Pressable>
  );
}

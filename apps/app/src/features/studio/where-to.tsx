/** 選系列、分類、品牌的時候，馬上看得到「發布後會在哪裡」（杜杜龍 2026-12-27）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Text } from "@kit/ui";
import { readNewSeries } from "@shared/new-series.ts";
import { pathsOf, UNSORTED } from "@shared/where.ts";
import { useDoc } from "./desk.ts";
import { useOptions } from "./parts.tsx";
import { UrlLine } from "./url-live.tsx";

export function WhereTo() {
  const { c, sp } = useTheme();
  const x = useDoc((d) => d.course);
  const o = useOptions();
  if (!o) return null;
  const s = o.series.find((v) => v.id === x.series && v.name !== UNSORTED);
  const { paths, note } = pathsOf({
    title: x.title, head: x.head, hosts: x.hosts, inDepot: x.inDepot, hidden: x.seriesHidden,
    series: s?.title || s?.name || readNewSeries(x.series)?.name || "",
    brands: x.brands.flatMap((id) => o.brands.find((b) => b.id === id)?.name ?? []),
    on: x.status === "published", link: x.scope === "link_login" || x.scope === "link_guest",
  });
  return (
    <View aria-live="polite" style={{ gap: sp(8), borderRadius: 14, backgroundColor: c.accentSoft, padding: sp(14) }}>
      <Text variant="callout" bold tone="accent">
        發布後會在這裡
      </Text>
      {paths.map((p) => (
        <Path key={p.slice(0, -1).join("/")} steps={p} />
      ))}
      {note ? <Text variant="callout">{note}</Text> : null}
      <UrlLine />
      <Text variant="caption" tone="muted">
        {x.cats.length ? `分類：${x.cats.join("、")}（用分類篩選也找得到）` : "還沒選分類"}
      </Text>
    </View>
  );
}
function Path({ steps }: { steps: readonly string[] }) {
  const { c, sp } = useTheme();
  return (
    <View aria-label={steps.join("，")} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(4), rowGap: 2 }}>
      {steps.map((t, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: sp(4), maxWidth: "100%" }}>
          {i ? <Icon name="chevron-forward" size={14} color={c.textMuted} /> : null}
          <Text variant="callout" bold={i === steps.length - 1} style={{ flexShrink: 1 }}>
            {t}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** 封面庫的格子：分種類、打字找、捲到底接著載。後台「封面庫」和「從現有的圖挑」用同一份。 */
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Chips, EmptyState, ErrorView, Field, Img, List, Press, SkeletonRows, Text } from "@kit/ui";
import { COVER_KINDS, type CoverItem, type CoverKind, type CoverPage, type LooseItem, type LoosePage } from "@shared/covers.ts";
import { sizeText } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";

export type CoverTab = CoverKind | "loose";
type Props = {
  start?: CoverTab;
  /** 圖點下去做什麼。 */
  onPic: (x: CoverItem) => void;
  /** 名字點下去；沒有就和圖一樣。 */
  onName?: (x: CoverItem) => void;
  /** 多一格「沒人在用」：挑圖的時候才要。 */
  loose?: boolean;
};
export function CoverLibrary({ start, onPic, onName, loose }: Props) {
  const { sp } = useTheme();
  const [picked, setTab] = useState<CoverTab | null>(start ?? null);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  // 還沒有選的時候不指定，伺服器會給第一種有東西的。
  const used = useMore<CoverItem, CoverPage>(picked === "loose" ? null : withQuery("/admin/covers", { kind: picked ?? undefined, q: q || undefined }));
  const tab = picked ?? used.first?.kind ?? "list";
  const free = useMore<LooseItem, LoosePage>(loose && tab === "loose" ? "/admin/loose?tab=pic" : null);
  const box = tab === "loose" ? free : used;
  const counts = used.first?.counts;
  const kinds = (Object.keys(COVER_KINDS) as CoverKind[]).map((k) => ({ key: k as CoverTab, label: COVER_KINDS[k], ...(counts ? { count: counts[k] } : {}) }));
  const items: CoverItem[] = tab === "loose" ? free.items.map((x) => ({ id: x.key, title: x.name, sub: `${dayText(x.at.slice(0, 10))}・${sizeText(x.bytes)}`, pic: x.pic!, whole: null, path: null })) : used.items;
  return (
    <View style={{ gap: sp(12) }}>
      <Chips scroll options={loose ? [...kinds, { key: "loose" as CoverTab, label: "沒人在用" }] : kinds} value={tab} onChange={setTab} />
      {tab === "loose" ? null : <Field kind="search" label="找封面" value={text} onChange={setText} placeholder={tab === "person" ? "名字" : "課名、系列"} clearable />}
      {box.fail && !box.items.length ? (
        <ErrorView fail={box.fail} onRetry={box.reload} />
      ) : box.loading ? (
        <SkeletonRows />
      ) : (
        <PicGrid
          round={tab === "person"}
          items={items}
          more={box.more}
          busy={box.loadingMore}
          empty={<EmptyState icon="ph-image" title={q ? "找不到" : "這裡沒有圖"} body={q ? "換個字試試。" : "有放封面的才會出現在這裡。"} />}
          render={(x) => <Tile key={x.id} x={x} round={tab === "person"} onPic={() => onPic(x)} onName={onName && x.path ? () => onName(x) : undefined} />}
        />
      )}
    </View>
  );
}
type GridProps<T> = { items: T[]; round?: boolean; more: (() => void) | null; busy: boolean; empty: ReactNode; render: (x: T) => ReactNode };
/** 一排放幾張看寬度：封面是橫的，一格至少 150；人物照是圓的，可以小一點。 */
export function PicGrid<T extends { id?: string; key?: string }>({ items, round, more, busy, empty, render }: GridProps<T>) {
  const { sz, sp } = useTheme();
  const { width } = useLayout();
  const [w, setW] = useState(Math.min(width, 640));
  const min = sz(round ? 104 : 150);
  const cols = Math.max(2, Math.min(6, Math.floor((w + sp(12)) / (min + sp(12)))));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <List items={items} keyOf={(x) => x.id ?? x.key!} columns={cols} gap={sp(12)} rowHeight={Math.round((w / cols) * (round ? 1 : 0.56)) + sz(48)} render={render} more={more} footer={busy ? <SkeletonRows count={2} /> : null} empty={empty} />
    </View>
  );
}
function Tile({ x, round, onPic, onName }: { x: CoverItem; round: boolean; onPic: () => void; onName?: (() => void) | undefined }) {
  const { sp } = useTheme();
  const name = (
    <View style={{ paddingTop: sp(5), alignItems: round ? "center" : "stretch" }}>
      <Text variant="callout" bold lines={1}>
        {x.title}
      </Text>
      {x.sub ? (
        <Text variant="caption" tone="muted" lines={1}>
          {x.sub}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View>
      <Press label={onName ? `放大看：${x.title}` : x.title} onPress={onPic}>
        <Img src={x.pic} w={220} ratio={round ? 1 : 16 / 9} radius={round ? 999 : 12} />
        {onName ? null : name}
      </Press>
      {onName ? (
        <Press squeeze="none" label={`打開：${x.title}`} onPress={onName} style={{ minHeight: 44 }}>
          {name}
        </Press>
      ) : null}
    </View>
  );
}

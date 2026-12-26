/** 順序：課程活動、安麗產品的大卡（和標記一起按「發布」才生效）；品牌放開就生效。 */
import { View } from "react-native";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { Cover } from "@kit/content";
import { useTheme } from "@kit/theme";
import { ErrorView, flashText, FormBlock, ListRow, SkeletonRows, SortList, Text, undoBar } from "@kit/ui";
import { type CardsTiles, inOrder, reordered, type TileLine } from "@shared/walk/find.ts";
import { Cols } from "../setting/cols.tsx";

const PATH = "/admin/cards/tiles";
export function Orders({ list, onChange }: { list: string[]; onChange: (list: string[]) => void }) {
  const { data, fail, loading, reload } = useApi<CardsTiles>(PATH, { fresh: 0 });
  if (!data) return loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />;
  const band = (title: string, tiles: TileLine[]) => <Band title={title} items={inOrder(tiles, list)} onChange={(x) => onChange(reordered(list, x.map((t) => t.id)))} />;
  return (
    <Cols
      left={
        <>
          {band(data.names.courses, data.courses)}
          <FormBlock title="其他的順序">
            <ListRow icon="ph-list" title="找課頁的標題列" subtitle="哪一列在上面、叫什麼" href="/admin/heads" />
            <ListRow icon="ph-rows" title="中心頁的分頁" subtitle="課表、EDM、重播…" href="/admin/center-tabs" />
            <ListRow icon="ph-images" title="相簿的分類" subtitle="海報、課表、封面…" href="/admin/albums" />
          </FormBlock>
        </>
      }
      right={
        <>
          {band(data.names.amway, data.amway)}
          <Brands title={data.names.brands} all={data.brands} />
        </>
      }
    />
  );
}
function Band({ title, hint, items, onChange }: { title: string; hint?: string; items: readonly TileLine[]; onChange: (next: TileLine[]) => void }) {
  return (
    <FormBlock title={title} hint={hint ?? "按住左邊的點可以拖。新增的系列會接在最後面。"}>
      {items.length ? <SortList items={items} keyOf={(x) => x.id} label={(x) => x.title} onChange={onChange} render={(x) => <Line x={x} />} /> : <Text tone="muted">現在沒有卡片</Text>}
    </FormBlock>
  );
}
function Line({ x }: { x: TileLine }) {
  const { sp, sz } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
      <View style={{ width: sz(72) }}>
        <Cover pic={x.pic} logo={x.logo} title={x.title} tint={x.tint} w={72} radius={8} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={2}>
          {x.title}
        </Text>
        {x.courses > 1 ? (
          <Text variant="caption" tone="muted">
            {x.courses} 張卡
          </Text>
        ) : null}
      </View>
    </View>
  );
}
function Brands({ title, all }: { title: string; all: readonly TileLine[] }) {
  const send = async (next: TileLine[]) => {
    const full = [...next, ...all.filter((x) => !next.some((y) => y.id === x.id))];
    try {
      const { undo } = await mutate<CardsTiles, { undo: Parameters<typeof undoBar>[0] }>(PATH, (d) => ({ ...d, brands: full }), () => api("PUT", "/studio/brands/order", { ids: full.map((x) => x.id) }));
      undoBar(undo, () => refresh(PATH, "/find"));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    refresh(PATH, "/find");
  };
  return <Band title={title} hint="放開就生效。沒有標誌、或裡面沒有內容的品牌不會出現在找課頁，這裡也不列。" items={all.filter((x) => x.courses)} onChange={(x) => void send(x)} />;
}

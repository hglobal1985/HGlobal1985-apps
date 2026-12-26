/** 搜尋結果：打字就跳；停下來再補「意思相近」和「影片裡講過的話」。沒權限的也列，寫原因。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi, useMore, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { TileLine } from "@kit/content";
import { Button, CardGrid, Chips, EmptyState, ErrorView, fromPic, Icon, Img, List, LoadingRow, Press, Section, SkeletonRows, Text } from "@kit/ui";
import { clock } from "@shared/time.ts";
import { FOUND, type FoundGroup, type FoundKind, type SearchDeep, type SearchPage } from "@shared/walk/search.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { AddButton } from "../lists/add.tsx";
import { Tag } from "./browse.tsx";
import { SEED } from "./memory.ts";
import { useSettled } from "./settled.ts";

/** 「全部」那一頁每一組先列幾筆；按「看全部」換到那一種。 */
const FEW: Partial<Record<FoundKind, number>> = { course: 4, person: 3, series: 3, brand: 3, center: 3, recipe: 3, photo: 8, file: 3 };
const ORDER: FoundKind[] = ["person", "center", "series", "brand", "course", "lesson", "recipe", "file", "photo"];

const Row = ({ tile, kind = false }: { tile: Tile; kind?: boolean }) => <TileLine tile={tile} kind={kind} action={["course", "lesson", "series", "recipe"].includes(tile.kind) ? <AddButton what={{ kind: tile.kind, id: tile.id }} title={tile.title} /> : undefined} />;

export function Results({ q, onWord }: { q: string; onWord: (q: string) => void }) {
  const { c, sp } = useTheme();
  const [pick, setPick] = useState<FoundKind | "all">("all");
  const { data, fail, loading, busy } = useApi<SearchPage>(withQuery("/search", { q, seed: SEED }), { keep: true, fresh: 900 });
  const exact = data?.how === "exact" ? data.groups.reduce((n, g) => n + g.total, 0) : 0;
  const settled = useSettled(q);
  const deep = useApi<SearchDeep>(settled && data && !busy ? withQuery("/search/deep", { q: settled, n: exact }) : null, { fresh: 900 });
  const [all, setAll] = useState("");
  const wide = useApi<SearchDeep>(settled && all === settled ? withQuery("/search/deep", { q: settled, all: 1 }) : null, { fresh: 900 });
  if (loading) return <SkeletonRows count={6} />;
  if (!data) return <ErrorView fail={fail} />;
  const groups = ORDER.flatMap((k) => data.groups.find((g) => g.kind === k) ?? []);
  const kind = groups.some((g) => g.kind === pick) ? pick : "all";
  const had = new Set(data.groups.flatMap((g) => g.items.map((x) => x.path)));
  const near = (wide.data ?? deep.data)?.near.filter((x) => !had.has(x.path)) ?? [];
  const more = wide.data ? 0 : (deep.data?.more ?? 0);
  const lines = deep.data?.lines ?? [];
  const pages = deep.data?.pages ?? [];
  return (
    <View style={{ gap: sp(14), opacity: busy ? 0.6 : 1 }}>
      {data.terms.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {data.terms.slice(0, 3).map((t) => (
            <Tag key={t} label={t} onPress={() => onWord(t)} />
          ))}
        </View>
      ) : null}
      {groups.length > 1 ? <Chips scroll value={kind} onChange={setPick} options={[{ key: "all", label: "全部" }, ...groups.map((g) => ({ key: g.kind, label: FOUND[g.kind], count: g.total }))]} /> : null}
      {data.how === "near" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <Icon name="ph-info-fill" size={20} color={c.warning} />
          <Text variant="callout" tone="muted" style={{ flex: 1 }}>
            沒有完全符合「{data.q}」的，下面是最相近的。
          </Text>
        </View>
      ) : null}
      {data.how === "none" && !near.length && !lines.length && !pages.length ? <EmptyState icon="search" title={`找不到「${data.q}」`} body="換一個短一點的詞，或用說的試試看。說錯字、打錯字都沒關係。" /> : null}
      {data.person && kind === "all" ? (
        <Section title="找到這位分享者" icon="person" look="plain" gap={2}>
          <TileLine tile={data.person} kind={false} />
        </Section>
      ) : null}
      {kind === "all" ? groups.filter((g) => g.kind !== "person" || !data.person).map((g) => <Group key={g.kind} g={g} onAll={() => setPick(g.kind)} />) : <All key={`${kind}:${q}`} q={q} kind={kind} />}
      {kind === "all" && lines.length ? (
        <Section title="影片裡講過這句話" icon="ph-chat-circle-text-fill" gap={2}>
          {lines.map((x) => (
            <TileLine key={`${x.tile.id}:${x.sec}`} tile={{ ...x.tile, seconds: 0 }} href={`${x.tile.path}${x.tile.path.includes("?") ? "&" : "?"}t=${Math.floor(x.sec)}`} note={`${clock(x.sec)}　${x.text}`} />
          ))}
        </Section>
      ) : null}
      {kind === "all" && pages.length ? (
        <Section title="檔案裡寫到這句話" icon="ph-file-text-fill" gap={2}>
          {pages.map((x) => (
            <TileLine key={`${x.file}:${x.page}`} tile={{ ...x.tile, seconds: 0 }} href={`${x.tile.path}${x.tile.path.includes("?") ? "&" : "?"}d=${encodeURIComponent(x.file)}&p=${x.page}`} note={`《${x.name}》第 ${x.page} 頁　${x.text}`} />
          ))}
        </Section>
      ) : null}
      {kind === "all" && near.length ? (
        <Section title="意思相近的" icon="ph-sparkle-fill" gap={2}>
          {near.map((t) => (
            <Row key={t.path} tile={t} kind />
          ))}
          {more ? <Button fullWidth variant="secondary" loading={wide.loading} label={`再看 ${more} 筆`} onPress={() => setAll(settled)} /> : null}
        </Section>
      ) : null}
      {deep.loading ? <LoadingRow /> : null}
    </View>
  );
}
function Group({ g, onAll }: { g: FoundGroup; onAll: () => void }) {
  const few = g.items.slice(0, FEW[g.kind] ?? g.items.length);
  return (
    <Section title={FOUND[g.kind]} count={g.total} look="plain" gap={2} onMore={g.total > few.length ? onAll : undefined}>
      {g.kind === "photo" ? <Photos items={few} /> : few.map((t) => <Row key={t.id} tile={t} />)}
    </Section>
  );
}
/** 只看一種：捲到底自動再拿。 */
function All({ q, kind }: { q: string; kind: FoundKind }) {
  const { items, loading, fail, more, loadingMore } = useMore<Tile>(withQuery("/search/more", { q, kind, seed: SEED }), { fresh: 900 });
  if (loading) return <SkeletonRows count={6} />;
  if (fail && !items.length) return <ErrorView fail={fail} />;
  if (kind === "photo") return <List items={items} keyOf={(t) => t.id} columns={3} gap={6} rowHeight={150} more={more} render={(t) => <Photo t={t} />} />;
  return (
    <>
      <List items={items} keyOf={(t) => t.id} rowHeight={82} more={more} render={(t) => <Row tile={t} />} />
      {loadingMore ? <LoadingRow /> : null}
    </>
  );
}
const Photos = ({ items }: { items: Tile[] }) => (
  <CardGrid min={82} gap={6}>
    {items.map((t) => (
      <Photo key={t.id} t={t} />
    ))}
  </CardGrid>
);
const Photo = ({ t }: { t: Tile }) => (
  <Press href={t.path} squeeze="row" label={t.title}>
    <Img {...fromPic(t.pic)} w={130} ratio={3 / 4} radius={8} />
  </Press>
);

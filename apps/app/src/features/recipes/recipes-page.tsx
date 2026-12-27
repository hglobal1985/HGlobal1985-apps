/** 食譜（/recipes）：分類、搜尋、排序；登入的人可以投稿，總部可以整理分類。 */
import { useDeferredValue, useMemo, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useRoom, useTheme } from "@kit/theme";
import { Chips, EmptyState, ErrorView, Fab, Field, fromPic, Img, lazyPart, List, Menu, Pill, Press, Screen, SkeletonRows, Text } from "@kit/ui";
import { centerTitle } from "@shared/walk/center.ts";
import type { RecipeCard, RecipesPage as Page } from "@shared/walk/recipe.ts";
import { useHeadName } from "@/features/find/head-name.ts";
import { ShareButton } from "@/features/share/share-button.tsx";

const Kinds = lazyPart(() => import("./kinds-sheet.tsx"));
type Sort = "any" | "new" | "old";
const SORT: Record<Sort, string> = { any: "隨便看看", new: "最新上傳的在前面", old: "最早上傳的在前面" };
/** 每次打開 App 換一種順序，但是這次用的時候不會一直變。 */
const SEED = Math.floor(Math.random() * 1e6);
const shuffle = (id: string): number => [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 1_000_003, SEED);

export default function RecipesPage() {
  const { viewer } = useSession();
  const { sp } = useTheme();
  const name = useHeadName("recipes");
  const [q, setQ] = useStay("q", "");
  const [kind, setKind] = useStay("kind", "all");
  const [sort, setSort] = useStay<Sort>("sort", "any");
  const [open, setOpen] = useState(false);
  const cols = Math.max(2, Math.floor(useRoom("wide") / sp(196)));
  const find = useDeferredValue(q.trim());
  const { data, fail, loading, reload } = useApi<Page>(withQuery("/recipes", { q: find || undefined }), { fresh: 60, keep: true });
  const all = useMemo(() => (data?.items ?? []).filter((x) => x.state === "on"), [data]);
  const on = useMemo(() => {
    const list = all.filter((x) => kind === "all" || x.kind.id === kind);
    if (sort === "any") return list.sort((a, b) => shuffle(a.id) - shuffle(b.id));
    return list.sort((a, b) => (sort === "new" ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
  }, [all, kind, sort]);
  const hold = (data?.items ?? []).filter((x) => x.state !== "on");
  return (
    <Screen
      title={name}
      up="/find"
      width="wide"
      onRefresh={reload}
      right={<ShareButton title={name} url="/recipes" />}
      fab={viewer ? <Fab label="新增食譜" onPress={() => go("/recipes/new")} /> : undefined}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder="找食譜名稱、食材" clearable />
        </View>
        <Menu
          icon="time-outline"
          label="排序"
          items={[
            ...(Object.keys(SORT) as Sort[]).map((k) => ({ label: SORT[k], icon: sort === k ? ("checkmark" as const) : ("ellipse-outline" as const), onPress: () => setSort(k) })),
            data?.manage ? { label: "整理分類", icon: "pricetags-outline" as const, onPress: () => setOpen(true) } : null,
          ]}
        />
      </View>
      {data ? (
        <Chips
          scroll
          value={kind}
          onChange={setKind}
          options={[{ key: "all", label: "全部", count: all.length }, ...data.kinds.map((k) => ({ key: k.id, label: k.name, count: all.filter((x) => x.kind.id === k.id).length }))]}
        />
      ) : null}
      {loading ? <SkeletonRows count={6} picture /> : null}
      {fail && !data ? <ErrorView fail={fail} onRetry={reload} /> : null}
      {hold.length ? (
        <View style={{ gap: sp(8) }}>
          <Text variant="headline">{data?.manage ? "等你處理" : "還沒上線"}</Text>
          <List items={hold} keyOf={(x) => x.id} columns={cols} gap={sp(12)} rowHeight={230} render={(x) => <Tile r={x} />} />
          <Text variant="headline">全部食譜</Text>
        </View>
      ) : null}
      {data ? (
        <List
          items={on}
          keyOf={(x) => x.id}
          columns={cols}
          gap={sp(12)}
          rowHeight={230}
          empty={<EmptyState compact icon="restaurant-outline" title={find ? `找不到「${find}」` : "這裡還沒有食譜"} body={find ? "換個食材或菜名試試。" : viewer ? "按右下角的＋，寫下你的拿手菜。" : undefined} />}
          render={(x) => <Tile r={x} />}
        />
      ) : null}
      {open && data ? <Kinds kinds={data.kinds} onClose={() => setOpen(false)} /> : null}
    </Screen>
  );
}
const HOLD = { draft: ["還沒送出", "warning"], wait: ["等審核", "warning"], on: ["", "muted"] } as const;
/** 一張：封面、名稱，最下面左邊是上傳的人、右邊是中心（杜杜龍 2026-11-26）。 */
function Tile({ r }: { r: RecipeCard }) {
  const { c, sp, look } = useTheme();
  const [say, tone] = HOLD[r.state];
  return (
    <Press squeeze="row" href={r.path} label={r.title} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
      <Img {...fromPic(r.pic)} w={220} ratio={1}>
        {say ? (
          <View style={{ position: "absolute", left: 8, top: 8 }}>
            <Pill label={say} tone={tone} />
          </View>
        ) : null}
        {r.videos ? (
          <View style={{ position: "absolute", right: 8, bottom: 8 }}>
            <Pill label={`${r.videos} 影片`} tone="solid" icon="play" />
          </View>
        ) : null}
      </Img>
      <View style={{ flex: 1, padding: sp(10), gap: sp(4), justifyContent: "space-between" }}>
        <Text bold lines={2}>
          {r.title}
        </Text>
        <View style={{ flexDirection: "row", gap: sp(6), justifyContent: "space-between" }}>
          <Text variant="caption" tone="muted" lines={1} style={{ flexShrink: 1 }}>
            {r.by}
          </Text>
          <Text variant="caption" tone="accent" lines={1} style={{ flexShrink: 0, maxWidth: "62%" }}>
            {centerTitle(r.center)}
          </Text>
        </View>
      </View>
    </Press>
  );
}

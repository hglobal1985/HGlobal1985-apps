/** 食譜（/recipes）：版面是找課每一區共用的那一頁（find/gallery.tsx），多了排序；登入的人可以投稿，總部可以整理分類。 */
import { useDeferredValue, useMemo, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { lazyPart, Menu, Text } from "@kit/ui";
import { centerTitle } from "@shared/walk/center.ts";
import type { RecipeCard, RecipesPage as Page } from "@shared/walk/recipe.ts";
import { useHeadName } from "@/features/find/head-name.ts";
import { Gallery, type GalleryItem } from "@/features/find/gallery.tsx";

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
  const [sort, setSort] = useStay<Sort>("sort", "any");
  const [open, setOpen] = useState(false);
  const find = useDeferredValue(q.trim());
  const { data, fail, reload } = useApi<Page>(withQuery("/recipes", { q: find || undefined }), { fresh: 60, keep: true });
  const on = useMemo(() => {
    const list = (data?.items ?? []).filter((x) => x.state === "on");
    if (sort === "any") list.sort((a, b) => shuffle(a.id) - shuffle(b.id));
    else list.sort((a, b) => (sort === "new" ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
    return list.map(itemOf);
  }, [data, sort]);
  const ask = useMemo(() => ({ q, setQ }), [q, setQ]);
  const hold = (data?.items ?? []).filter((x) => x.state !== "on");
  return (
    <>
      <Gallery
        where="recipes"
        title={name}
        url="/recipes"
        hint="找食譜名稱、食材"
        items={data ? on : undefined}
        tags={(data?.kinds ?? []).map((k) => ({ key: k.id, label: k.name }))}
        ratio={1}
        fail={fail}
        reload={reload}
        ask={ask}
        add={viewer ? { label: "寫一份食譜", href: "/recipes/new" } : undefined}
        tool={
          <Menu
            icon="time-outline"
            label="排序"
            items={[
              ...(Object.keys(SORT) as Sort[]).map((k) => ({ label: SORT[k], icon: sort === k ? ("checkmark" as const) : ("ellipse-outline" as const), onPress: () => setSort(k) })),
              data?.manage ? { label: "整理分類", icon: "pricetags-outline" as const, onPress: () => setOpen(true) } : null,
            ]}
          />
        }
        head={
          hold.length
            ? (wall) => (
                <View style={{ gap: sp(8) }}>
                  <Text variant="headline">{data?.manage ? "等你處理" : "還沒上線"}</Text>
                  {wall(hold.map(itemOf))}
                  <Text variant="headline">全部食譜</Text>
                </View>
              )
            : undefined
        }
        empty={{ icon: "restaurant-outline", title: "這裡還沒有食譜", body: viewer ? "按上面的＋，寫下你的拿手菜。" : undefined }}
      />
      {open && data ? <Kinds kinds={data.kinds} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
const HOLD = { draft: "還沒送出", wait: "等審核", on: "" } as const;
/** 一張：封面、名稱，最下面左邊是上傳的人、右邊是中心（杜杜龍 2026-11-26）。 */
const itemOf = (r: RecipeCard): GalleryItem => ({
  id: r.id,
  path: r.path,
  title: r.title,
  sub: r.by,
  end: centerTitle(r.center),
  pic: r.pic,
  mark: HOLD[r.state] ? { label: HOLD[r.state], tone: "warning" } : undefined,
  corner: r.videos ? { label: `${r.videos} 影片`, icon: "play", tone: "solid" } : undefined,
  tags: [r.kind.id],
});

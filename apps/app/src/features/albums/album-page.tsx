/**
 * 相簿：首頁（最新上架＋每一類）、一類、一本、一張，每一層都有自己的網址。
 * 只能看：照片到原本的中心頁、課程頁放和換（杜杜龍 2026-12-20）。每一層的版面都一樣：名稱在工具列、搜尋、內容。
 */
import { useLocalSearchParams } from "expo-router";
import { useDeferredValue, useState, type ReactNode } from "react";
import { View } from "react-native";
import { CardRow } from "@kit/content";
import { useApi, useMore, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { useRoom, useTheme } from "@kit/theme";
import { Button, CardGrid, Chips, EmptyState, ErrorView, Field, List, LoadingRow, Menu, type MenuItem, Press, Screen, Section, SkeletonRows, Text } from "@kit/ui";
import { albumUrl } from "@shared/first/walk.ts";
import { ALBUM_SORTS, type AlbumFolder, type AlbumHome, type AlbumPage as Page, type AlbumSearch, type AlbumShot, type AlbumSort, albumSorts } from "@shared/walk/album.ts";
import type { SearchPhotos } from "@shared/walk/search.ts";
import { useSettled } from "../find/settled.ts";
import { ShareButton } from "../share/share-button.tsx";
import { Shelf, Thumb } from "./parts.tsx";
import { albumOf, PhotoViewer, useWall, viewShot } from "./wall.tsx";

const plain = (x: string): string => {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
};
export default function AlbumPage() {
  const p = useLocalSearchParams<{ path?: string | string[] }>();
  const path = [p.path ?? []].flat().map(plain).join("/");
  return path ? <Inside key={path} path={path} /> : <Home />;
}

/** 搜尋框，右邊一顆小圓鈕（排序、大小、選好幾張）。 */
function Bar({ q, setQ, hint, tools }: { q: string; setQ: (v: string) => void; hint: string; tools: (MenuItem | null)[] }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
      <View style={{ flex: 1 }}>
        <Field kind="search" value={q} onChange={setQ} placeholder={hint} clearable />
      </View>
      <Menu icon="options-outline" label="排序和大小" items={tools} />
    </View>
  );
}
function Home() {
  const [q, setQ] = useStay("q", "");
  const find = useDeferredValue(q.trim());
  const { data: d, fail, reload } = useApi<AlbumHome>("/albums", { fresh: 120 });
  const hits = useFind(find);
  return (
    <Screen title="相簿" up="/find" width="wide" onRefresh={reload} right={<ShareButton title="相簿" url="/album" />} footer={find ? hits.footer : undefined}>
      <Bar q={q} setQ={setQ} hint="找圖上的字、活動、日期" tools={find ? hits.tools : []} />
      {find ? hits.view : null}
      {!d && !find ? fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} picture /> : null}
      {d && !find ? (
        <>
          {d.latest.length ? <Latest list={d.latest} /> : <EmptyState icon="images-outline" title="還沒有照片" body="在中心頁、課程頁放的照片會自動出現在這裡。" />}
          <CardGrid min={150}>
            {d.groups.map((g) => (
              <Shelf key={g.key} title={g.title} count={g.photos} pics={g.pics} path={g.path} />
            ))}
          </CardGrid>
        </>
      ) : null}
    </Screen>
  );
}
/** 最上面一條橫向的「最新上架」：全站最新的 24 張。 */
function Latest({ list }: { list: readonly AlbumShot[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Section title="最新上架" icon="sparkles-outline">
      <CardRow width={112}>
        {list.map((x, i) => (
          <Thumb key={x.id} x={x} w={120} ratio={3 / 4} onPress={() => setOpen(i)} />
        ))}
      </CardRow>
      {open !== null ? <PhotoViewer shots={list.map((x) => viewShot(x, 120))} start={open} album={albumOf(list[open]!)} onIndex={setOpen} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}
/** 一類、一本。 */
function Inside({ path }: { path: string }) {
  const [q, setQ] = useStay("q", "");
  const [wide, setWide] = useStay<"here" | "all">("where", "here");
  const [sort, setSort] = useStay<AlbumSort | "">("sort", "");
  const find = useDeferredValue(q.trim());
  const { sp } = useTheme();
  const url = albumUrl(path);
  const { items, first, more, loadingMore, loading, fail, reload } = useMore<AlbumShot, Page>(sort ? `${url}&sort=${sort}` : url, { fresh: 120 });
  const folder = first?.folder;
  const group = first?.group;
  const at = folder?.path.slice(7) ?? group?.key ?? path;
  const hits = useFind(find, wide === "here" ? plain(at) : undefined);
  const name = folder?.title ?? group?.title ?? "相簿";
  const sorts = group ? albumSorts(group.key) : [];
  const wall = useWall({ shots: items, ratio: group && /edm|schedule/.test(group.key) ? 3 / 4 : group?.key === "course" ? 3 / 4 : 1, album: "here", open: first?.open, more });
  const pick = sorts.map((s) => ({ label: ALBUM_SORTS[s], icon: (sort || sorts[0]) === s ? ("checkmark" as const) : ("ellipse-outline" as const), onPress: () => setSort(s) }));
  return (
    <Screen title={name} subtitle={folder?.sub} up={folder && group ? group.path : "/album"} width="wide" onRefresh={reload} right={first ? <ShareButton title={name} url={folder?.path ?? group!.path} /> : undefined} footer={find ? hits.footer : wall.footer}>
      <Bar q={q} setQ={setQ} hint={`在「${name}」裡找`} tools={find ? hits.tools : [...(items.length > 1 ? pick : []), ...(items.length ? wall.tools : [])]} />
      {find ? (
        <>
          <Chips
            value={wide}
            onChange={setWide}
            options={[
              { key: "here", label: `只找${name}` },
              { key: "all", label: "找全部相簿" },
            ]}
          />
          {hits.view}
        </>
      ) : loading ? (
        <SkeletonRows count={6} picture />
      ) : fail && !first ? (
        fail.status === 404 ? (
          <EmptyState icon="images-outline" title="找不到這本相簿" body="可能改了名字，或是照片都拿掉了。" action={<Button label="看全部相簿" href="/album" />} />
        ) : (
          <ErrorView fail={fail} onRetry={reload} />
        )
      ) : first?.folders.length ? (
        <Folders list={first.folders} />
      ) : (
        <>
          {folder?.from ? (
            <Press href={folder.from.path} squeeze="none" style={{ alignSelf: "flex-start", paddingVertical: sp(2) }}>
              <Text variant="callout" tone="accent" bold>{`前往「${folder.from.title}」 ›`}</Text>
            </Press>
          ) : null}
          {wall.view}
          {loadingMore ? <LoadingRow /> : null}
        </>
      )}
    </Screen>
  );
}
function Folders({ list }: { list: readonly AlbumFolder[] }) {
  const { sp } = useTheme();
  const cols = Math.max(2, Math.floor(useRoom("wide") / sp(178)));
  return <List items={list} keyOf={(f) => f.path} columns={cols} gap={sp(12)} rowHeight={230} render={(f) => <Shelf title={f.title} sub={f.sub} count={f.count} pics={f.pics} path={f.path} />} />;
}
/** 搜尋結果：先列相簿，再列照片；停下來看的時候補「意思相近的」（搜「下午茶」找得到寫「午茶交流會」的海報）。within＝只在這一類、這一本裡找。 */
function useFind(q: string, within?: string): { view: ReactNode; footer: ReactNode; tools: MenuItem[] } {
  const { sp } = useTheme();
  const { data: d, fail, loading, busy, reload } = useApi<AlbumSearch>(q ? withQuery("/albums/search", { q, in: within }) : null, { fresh: 120, keep: true });
  const settled = useSettled(q);
  const close = useApi<SearchPhotos>(settled && d && !busy ? withQuery("/search/photos", { q: settled }) : null, { fresh: 900 });
  const had = new Set(d?.items.map((x) => x.id));
  const near = close.data?.items.filter((x) => !had.has(x.id) && (!within || plain(x.path).startsWith(`/album/${within}/`))) ?? [];
  const wall = useWall({ shots: d?.items ?? [], ratio: 1, also: { title: "意思相近的", shots: near } });
  return {
    footer: wall.footer,
    tools: wall.tools,
    view: loading ? (
      <SkeletonRows count={4} picture />
    ) : fail && !d ? (
      <ErrorView fail={fail} onRetry={reload} />
    ) : d && !d.folders.length && !d.items.length && !near.length ? (
      close.loading ? <LoadingRow /> : <EmptyState compact icon="search-outline" title={`找不到「${q}」`} body="換一個詞試試：活動名稱、日期（12/12）、圖上看得到的字。" />
    ) : d ? (
      <View style={{ gap: sp(14) }}>
        {!within && d.folders.length ? (
          <CardRow width={140}>
            {d.folders.map((f) => (
              <Shelf key={f.path} title={f.title} count={f.count} pics={f.pics} path={f.path} />
            ))}
          </CardRow>
        ) : null}
        {d.items.length ? <Text tone="muted">{d.more ? `先列出 ${d.items.length} 張，多打幾個字找得更準` : `${d.items.length} 張照片`}</Text> : null}
        {wall.view}
        {close.loading ? <LoadingRow /> : null}
      </View>
    ) : null,
  };
}

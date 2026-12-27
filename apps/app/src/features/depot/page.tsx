/**
 * 找課的「檔案下載」（/files）：先搜尋，或從品牌、分類、資料夾進去。檔案是課程教材用到的，加上管理員直接放進來的。
 *   /files?folder=資料夾、/files?all=1（全部）、/files?tag=none（還沒有標籤的，管理員才有）、/files?brand=品牌（舊連結）
 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useRoom, useTheme } from "@kit/theme";
import { ErrorView, Field, List, ListRow, Press, Screen, Section, shareIcon, shareLink, SkeletonRows, Text, TopBarButton } from "@kit/ui";
import { DEPOT, DEPOT_TYPES, type DepotHome, type DepotTag, type DepotType, LOOSE } from "@shared/depot.ts";
import { TagPic } from "../admin/files/pics.tsx";
import { useHeadName } from "../find/head-name.ts";
import { useSettled } from "../find/settled.ts";
import { kidsOf, wayTo } from "../locker/core.ts";
import { FolderMenu } from "../locker/folder-menu.tsx";
import { FolderRow } from "../locker/parts.tsx";
import type { LockerFolder } from "@shared/locker.ts";
import { usePut } from "./add-menu.tsx";
import { useFiles } from "./files.tsx";
import { DEPOT_LEVELS } from "./put-sheet.tsx";
import { TagPage } from "./tag-page.tsx";

const folderPath = (id: string): string => (id ? `/files?folder=${encodeURIComponent(id)}` : "/files");
export default function FilesPage() {
  const p = useLocalSearchParams<{ tag?: string; brand?: string; folder?: string; all?: string; q?: string }>();
  const tag = p.tag ?? p.brand;
  if (tag && tag !== LOOSE) return <TagPage tag={tag} />;
  return <Home key={`${tag ?? ""}/${p.folder ?? ""}/${p.all ?? ""}`} loose={tag === LOOSE} folder={p.folder ?? ""} all={p.all} ask={p.q ?? ""} />;
}

function Home({ loose, folder, all, ask }: { loose: boolean; folder: string; all?: string; ask: string }) {
  const { data, fail, reload } = useApi<DepotHome>("/depot", { fresh: 60 });
  const name = useHeadName("files");
  const [text, setText] = useStay("q", ask);
  const q = useSettled(text.trim(), 350);
  const ofList = data?.lists.find((d) => d.id === folder);
  const title = loose ? "還沒有標籤的檔案" : all ? "全部檔案" : (data?.folders.find((d) => d.id === folder)?.name ?? ofList?.name ?? name);
  const top = !loose && !folder && !all;
  const put = usePut({ folder, folders: data?.folders ?? [] });
  const share = () => shareLink({ title: `${title}（寰宇行動大學）`, url: folder ? folderPath(folder) : all ? "/files?all=1" : "/files" });
  const right = (
    <>
      <TopBarButton icon={shareIcon()} label="分享" onPress={share} />
      {data?.edit && !folder.startsWith("c:") ? <TopBarButton icon="add" label="放東西進來" onPress={put.open} /> : null}
    </>
  );
  const up = top ? "/find" : folder ? folderPath(data?.folders.find((d) => d.id === folder)?.parent ?? "") : "/files";
  const search = <Field kind="search" icon="search" value={text} onChange={setText} placeholder={top ? `找檔名、課程、講師${data ? `（${data.total} 個檔案）` : ""}` : "在這裡面找"} clearable max={60} />;
  if (!data)
    return (
      <Screen title={title} up={up} width="wide">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} />}
      </Screen>
    );
  if (top && !text.trim())
    return (
      <Screen title={title} up={up} width="wide" right={right} top={search} onRefresh={reload}>
        <Front d={data} />
        {put.node}
      </Screen>
    );
  const type = DEPOT_TYPES.find((t) => t.key === all)?.key;
  return <Shelf key="shelf" of={{ tag: loose ? LOOSE : undefined, folder: folder || undefined, q }} waiting={!!text.trim() && !q} type={type} d={data} title={title} up={up} right={right} search={search} put={put.node} />;
}

type ShelfProps = { of: { tag?: string; folder?: string; q: string }; waiting: boolean; type?: DepotType; d: DepotHome; title: string; up: string; right: React.ReactNode; search: React.ReactNode; put: React.ReactNode };
/** 一批檔案（搜尋結果、資料夾、全部、還沒有標籤的）。 */
function Shelf({ of, waiting, type, d, title, up, right, search, put }: ShelfProps) {
  const shelf = useFiles({ ...of, q: of.q || undefined }, { edit: d.edit, folders: d.folders, type });
  const at = of.folder;
  return (
    <Screen title={title} subtitle={at ? wayTo(d.folders, at).map((x) => x.name).join(" › ") : undefined} up={up} width="wide" right={right} top={search} footer={shelf.footer} onRefresh={shelf.reload}>
      {at && !of.q ? <Folders d={d} parent={at} /> : null}
      {waiting ? <SkeletonRows count={5} picture /> : shelf.body}
      {put}
    </Screen>
  );
}

/** 首頁：沒有檔案的標籤不會出現（伺服器不給）。 */
function Front({ d }: { d: DepotHome }) {
  const { c, sp } = useTheme();
  const brands = d.tags.filter((t) => t.kind === "brand");
  const cats = d.tags.filter((t) => t.kind === "cat");
  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {DEPOT_TYPES.filter((t) => t.key !== "other").map((t) => (
          <Press key={t.key} label={`看${t.label}`} href={`/files?all=${t.key === "all" ? 1 : t.key}`} style={{ minHeight: 44, paddingHorizontal: sp(16), justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
            <Text bold variant="callout">
              {t.key === "all" ? "全部檔案" : t.label}
            </Text>
          </Press>
        ))}
      </View>
      {brands.length ? <Tiles title="品牌" tags={brands} /> : null}
      {cats.length ? <Tiles title="分類" tags={cats} /> : null}
      <Folders d={d} parent="" />
      {d.edit ? (
        <Section title="管理" look="plain">
          {d.loose ? <ListRow icon="pricetag-outline" title="還沒有標籤" subtitle="大家照標籤找檔案，貼上標籤才找得到" right={<Text bold tone="warning">{d.loose}</Text>} href={`/files?tag=${LOOSE}`} /> : null}
          <ListRow icon="settings-outline" title="檔案庫後台" subtitle="標籤的圖和短網址、回收桶、重複的檔案、紀錄" href="/admin/files" />
        </Section>
      ) : null}
    </>
  );
}
function Tiles({ title, tags }: { title: string; tags: readonly DepotTag[] }) {
  const { c, sp } = useTheme();
  const room = useRoom("wide");
  const per = Math.max(3, Math.min(8, Math.round(room / 135)));
  const w = Math.floor((room - 10 * (per - 1)) / per);
  return (
    <Section title={title} look="plain">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {tags.map((t) => (
          <Press key={t.no} label={`${t.name}，${t.n} 個檔案`} href={t.path} style={{ width: w, alignItems: "center", gap: sp(6), paddingVertical: sp(12), paddingHorizontal: 6, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
            <TagPic t={t} w={58} />
            <Text center bold variant="callout" lines={2}>
              {t.name}
            </Text>
            <Text center variant="tiny" tone="muted">{`${t.n} 個`}</Text>
          </Press>
        ))}
      </View>
    </Section>
  );
}
function Folders({ d, parent }: { d: DepotHome; parent: string }) {
  const [menu, setMenu] = useState<LockerFolder | null>(null);
  const room = useRoom("wide");
  const per = room >= 1000 ? 3 : room >= 640 ? 2 : 1;
  // 課程清單變成的資料夾排在最上面那一層；裡面放什麼跟著清單，這裡不能改。
  const kids = [...kidsOf(d.folders, parent), ...(parent ? [] : d.lists)];
  if (!kids.length) return null;
  const list = (
    <List
      items={kids}
      keyOf={(x) => x.id}
      columns={per}
      gap={per > 1 ? 14 : 0}
      rowHeight={57}
      render={(x) => "path" in x ? <FolderRow folder={x} say="跟著課程清單" href={folderPath(x.id)} /> : <FolderRow folder={x} href={folderPath(x.id)} onMenu={d.edit ? () => setMenu(x) : undefined} />}
    />
  );
  return (
    <>
      {parent ? list : <Section title="資料夾" look="plain">{list}</Section>}
      {menu ? <FolderMenu folder={menu} folders={d.folders} owner={DEPOT} url={folderPath(menu.id)} picks={DEPOT_LEVELS} onClose={() => setMenu(null)} /> : null}
    </>
  );
}

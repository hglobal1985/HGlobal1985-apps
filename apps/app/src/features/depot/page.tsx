/**
 * 找課的「檔案下載」（/files）：和其他區的「全部」同一種版面（杜杜龍 2026-12-30）：搜尋、標籤（品牌、分類）、縮圖或列表；「資料夾」也是其中一個標籤。檔案是課程教材用到的，加上管理員直接放進來的。
 *   /files?folder=資料夾、/files?all=1（全部）、/files?tag=none（還沒有標籤的，管理員才有）、/files?brand=品牌（舊連結）
 */
import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useRoom } from "@kit/theme";
import { Chips, ErrorView, Field, List, ListRow, Screen, Section, shareIcon, shareLink, SkeletonRows, Text, TopBarButton } from "@kit/ui";
import { DEPOT, DEPOT_TYPES, type DepotHome, type DepotType, LOOSE } from "@shared/depot.ts";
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

/** 標籤那一排的前兩顆。 */
const ALL = "all";
const DIRS = "dirs";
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
  const [pick, setPick] = useStay("tag", ALL);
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
  const search = <Field kind="search" icon="search" value={text} onChange={setText} placeholder={top ? "找檔名、課程、講師" : "在這裡面找"} clearable max={60} />;
  if (!data)
    return (
      <Screen title={title} up={up} width="wide">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} />}
      </Screen>
    );
  const type = DEPOT_TYPES.find((t) => t.key === all)?.key;
  return <Shelf key="shelf" front={top} of={{ tag: loose ? LOOSE : pick !== ALL && pick !== DIRS ? pick : undefined, folder: folder || undefined, q }} waiting={!!text.trim() && !q} type={type} d={data} pick={pick} setPick={setPick} title={title} up={up} right={right} search={search} put={put.node} />;
}

type ShelfProps = { /** 檔案下載的第一頁：多一排標籤。 */ front: boolean; pick: string; setPick: (v: string) => void; of: { tag?: string; folder?: string; q: string }; waiting: boolean; type?: DepotType; d: DepotHome; title: string; up: string; right: React.ReactNode; search: React.ReactNode; put: React.ReactNode };
/** 一批檔案（搜尋結果、資料夾、全部、還沒有標籤的）。 */
function Shelf({ front, pick, setPick, of, waiting, type, d, title, up, right, search, put }: ShelfProps) {
  const shelf = useFiles({ ...of, q: of.q || undefined }, { edit: d.edit, folders: d.folders, type });
  const at = of.folder;
  return (
    <Screen title={title} subtitle={at ? wayTo(d.folders, at).map((x) => x.name).join(" › ") : undefined} up={up} width="wide" right={right} top={search} footer={shelf.footer} onRefresh={shelf.reload}>
      {at && !of.q ? <Folders d={d} parent={at} /> : null}
      {front ? <Tags d={d} value={pick} onChange={setPick} /> : null}
      {front && pick === DIRS && !of.q ? <Dirs d={d} /> : waiting ? <SkeletonRows count={5} picture /> : shelf.body}
      {put}
    </Screen>
  );
}

/** 一排標籤：品牌、分類，照伺服器的順序；沒有檔案的標籤不會出現（伺服器不給）。 */
function Tags({ d, value, onChange }: { d: DepotHome; value: string; onChange: (v: string) => void }) {
  const dirs = kidsOf(d.folders, "").length + d.lists.length > 0 || d.edit;
  return <Chips scroll value={value} onChange={onChange} options={[{ key: ALL, label: "全部" }, ...(dirs ? [{ key: DIRS, label: "資料夾" }] : []), ...d.tags.map((t) => ({ key: String(t.no), label: t.name }))]} />;
}
function Dirs({ d }: { d: DepotHome }) {
  return (
    <>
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

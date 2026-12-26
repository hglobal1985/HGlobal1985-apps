/** 搜尋雲端檔案：檔名、內文、日期、照片上的字；可以只找這一櫃，也可以找全站看得到的。 */
import { useApi, withQuery } from "@kit/data";
import { EmptyState, ErrorView, List, SkeletonRows, Text } from "@kit/ui";
import type { LockerHit, LockerInfo, LockerSearch } from "@shared/locker.ts";
import { useLate } from "../chat/late.ts";
import { ofTab, type SortBy, type Tab } from "./core.ts";
import { useFileMenu } from "./file-menu.tsx";
import { FileRow, FolderRow } from "./parts.tsx";

const MOST = 200;
type Props = { text: string; scope: "mine" | "all"; owner: string; by: SortBy; tab: Tab; info: LockerInfo; /** 自己的資料夾怎麼打開；別人的那一頁沒有給（搜尋只列檔案）。 */ hrefOf?: (id: string) => string };
export function SearchView({ text, scope, owner, by, tab, info, hrefOf }: Props) {
  const q = useLate(text.trim(), 400);
  const { data, fail, loading, reload } = useApi<LockerSearch>(q ? withQuery("/locker/search", { q, scope, ...(scope === "mine" ? { owner } : {}) }) : null, { keep: true });
  if (!data) return fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={6} picture />;
  const files = ofTab(data.files, tab);
  const [n, d] = [files.length, tab === "all" ? data.folders.length : 0];
  if (!n && !d && !loading) return <EmptyState icon="search" title={`找不到「${q}」`} body="換短一點的字，或用日期找，例如 12/11。" />;
  return (
    <>
      <Text tone="muted">{`找到 ${[n ? `${n}${data.more ? " 個以上的" : " 個"}檔案` : "", d ? `${d} 個資料夾` : ""].filter(Boolean).join("、")}${n >= MOST ? "（只列最新的，請多打幾個字縮小範圍）" : ""}`}</Text>
      {hrefOf && d ? data.folders.map((x) => <FolderRow key={x.id} folder={x} href={hrefOf(x.id)} />) : null}
      <List items={files} keyOf={(f) => f.id} rowHeight={65} render={(f) => <Hit f={f} by={by} info={info} all={scope === "all"} />} />
    </>
  );
}
function Hit({ f, by, info, all }: { f: LockerHit; by: SortBy; info: LockerInfo; all: boolean }) {
  const own = f.owner === info.who.id;
  const menu = useFileMenu({ who: own ? info.who : { id: f.owner, name: f.by, code: null }, edit: own && info.edit, menu: info.menu, fixed: own && !!info.fixed });
  return (
    <>
      <FileRow file={f} by={by} hold={false} onPick={() => undefined} onMenu={menu.show} onShare={(x) => menu.show(x, "share")} note={[all && !own ? f.by : "", f.where, f.snippet].filter(Boolean).join("・")} />
      {menu.node}
    </>
  );
}

/** 整櫃：排序和分類固定在上面，下面是資料夾、縮圖格、一列一列的檔案。「我的雲端檔案」和「某某的頻道」共用。 */
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { put, useApi, withQuery } from "@kit/data";
import { go, useLayer, useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { kv } from "@kit/store";
import { useRoom, useTheme } from "@kit/theme";
import { Button, EmptyState, flashText, Icon, List, Press, Screen, TopBarButton, Text } from "@kit/ui";
import { atUrl } from "@shared/routes.ts";
import { NOWHERE } from "@shared/boot.ts";
import type { LockerFile, LockerFolder, LockerView } from "@shared/locker.ts";
import { ofPath } from "./acts.ts";
import { useAdd } from "./add-sheet.tsx";
import { filesIn, FIRST_SORT, isTile, kidsOf, lockerPath, ofTab, type Sort, SORTS, sortFiles, type Tab, wayTo } from "./core.ts";
import { useFileMenu } from "./file-menu.tsx";
import { FolderMenu } from "./folder-menu.tsx";
import { TileGrid, useZoom } from "./grid.tsx";
import { BoardHead, type Find } from "./head.tsx";
import { FileRow, FolderRow } from "./parts.tsx";
import { SearchView } from "./search-view.tsx";
import { cut, PasteBar, SelectBar } from "./select.tsx";
import { SettingsSheet } from "./settings-sheet.tsx";

const SORT_KEY = "locker:sort";
function firstSort(): Sort {
  const [by, dir] = (kv.get(SORT_KEY) ?? "").split(":");
  return SORTS.some((s) => s.key === by) ? { by: by as Sort["by"], desc: dir === "desc" } : FIRST_SORT;
}
type Props = {
  view: LockerView;
  folder: string;
  title: string;
  up?: string;
  /** 自己的那一頁（/me/space）；資料夾用 ?d= 換，不用再問網址是誰的。 */
  own?: boolean;
  /** 只有最外層才有的：主人的名片、LINE 綁定那一列。 */
  top?: ReactNode;
  foot?: ReactNode;
  /** 工具列右邊（分享）。 */
  right?: ReactNode;
  reload: () => Promise<unknown> | void;
};
export function LockerBoard({ view, folder, title, up, own, top, foot, right, reload }: Props) {
  const { sp } = useTheme();
  const { locker: info, folders } = view;
  const { who, edit } = info;
  const room = useRoom("wide");
  const member = !!useViewer();
  const [tab, setTab] = useStay<Tab>("tab", "all");
  const [sort, setSortNow] = useState(firstSort);
  const { zoom, setZoom } = useZoom();
  const [find, setFind] = useState<Find | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [dir, setDir] = useState<LockerFolder | null>(null);
  const [settings, setSettings] = useState(false);
  useLayer(!!picked, () => setPicked(null));
  useLayer(!!find, () => setFind(null));

  // 檔案太多，一次只給最新的：打開資料夾時再把那一層問齊。
  const inside = useApi<LockerView>(view.more && folder ? withQuery(ofPath(who.id), { folder }) : null, { keep: true });
  const source = view.more && folder && inside.data ? inside.data : view;
  const files = useMemo(() => sortFiles(ofTab(filesIn(source, folder), tab), sort), [source, folder, tab, sort]);
  const [tiles, rows] = useMemo(() => [files.filter(isTile), files.filter((f) => !isTile(f))], [files]);
  const kids = useMemo(() => (tab === "all" ? kidsOf(folders, folder) : []), [folders, folder, tab]);
  const way = wayTo(folders, folder);
  const hrefOf = useCallback((id: string) => (own ? (id ? `/me/space?d=${encodeURIComponent(id)}` : "/me/space") : lockerPath(who, folders, id)), [own, who, folders]);
  // 別人的資料夾：網址是誰的、哪一層，這裡都知道，先寫好就不用等伺服器認網址。
  useEffect(() => {
    if (own || !who.code) return;
    for (const d of kids) put(atUrl(hrefOf(d.id), ""), { ...NOWHERE, kind: "locker", id: who.id, rest: `d/${d.id}`, first: [ofPath(who.id)] });
  }, [own, who, kids, hrefOf]);

  const menu = useFileMenu({ who, edit, menu: info.menu, fixed: !!info.fixed, folders });
  const add = useAdd({ owner: who.id, folder, info });
  const onPick = useCallback((f: LockerFile) => {
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(f.id)) next.add(f.id);
      return next;
    });
  }, []);
  const setSort = useCallback((s: Sort) => {
    kv.set(SORT_KEY, `${s.by}:${s.desc ? "desc" : "asc"}`);
    setSortNow(s);
  }, []);
  const again = useCallback(async () => {
    await reload();
    flashText("已更新清單");
  }, [reload]);
  const chosen = picked ? files.filter((f) => picked.has(f.id)) : [];
  const cutting = !!cut.use((x) => x?.owner === who.id);
  const per = room >= 1000 ? 3 : room >= 640 ? 2 : 1;
  const whyAdd = edit ? undefined : "這是別人的雲端檔案";

  const head = picked ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 52 }}>
      <Button size="small" variant="cancel" label="取消" onPress={() => setPicked(null)} />
      <Text center bold style={{ flex: 1 }}>{`已選 ${chosen.length} 個`}</Text>
      <Button size="small" variant="secondary" label={chosen.length === files.length ? "全不選" : "全選"} onPress={() => setPicked(new Set(chosen.length === files.length ? [] : files.map((f) => f.id)))} />
    </View>
  ) : (
    <BoardHead sort={sort} onSort={setSort} tab={tab} onTab={setTab} find={find} onFind={setFind} here={info.mine ? "我的" : "這一櫃"} everywhere={member} whyAdd={whyAdd} onAdd={() => (whyAdd ? flashText(whyAdd) : add.open())} onSettings={() => setSettings(true)} onReload={() => void again()} />
  );
  return (
    <Screen title={title} up={up} width="wide" gap={12} right={edit ? <>{right}<TopBarButton icon="add" label="放檔案進來" onPress={add.open} /></> : right} top={head} onRefresh={again} footer={picked ? <SelectBar info={info} folders={folders} files={chosen} onDone={() => setPicked(null)} /> : cutting ? <PasteBar owner={who.id} folder={folder} /> : undefined}>
      {find?.text.trim() ? (
        <SearchView text={find.text} scope={find.scope} owner={who.id} by={sort.by} tab={tab} info={info} hrefOf={own ? hrefOf : undefined} />
      ) : (
        <>
          {folder ? <Way way={way} hrefOf={hrefOf} root={own ? "我的雲端檔案" : who.name} /> : top}
          {kids.length ? <List items={kids} keyOf={(d) => d.id} columns={per} gap={per > 1 ? 14 : 0} rowHeight={57} render={(d) => <FolderRow folder={d} href={picked ? undefined : hrefOf(d.id)} onPress={picked ? () => flashText("資料夾請用「搬移」：先選好檔案，再選要放的資料夾") : undefined} onMenu={edit && !picked ? () => setDir(d) : undefined} />} /> : null}
          {tiles.length ? <TileGrid files={tiles} by={sort.by} room={room} zoom={zoom} onZoom={setZoom} picked={picked} onPick={onPick} hold={edit} /> : null}
          {rows.length ? <List items={rows} keyOf={(f) => f.id} columns={per} gap={per > 1 ? 14 : 0} rowHeight={65} render={(f) => <FileRow file={f} by={sort.by} picked={picked ? picked.has(f.id) : undefined} onPick={onPick} hold={edit} onMenu={menu.show} onShare={(x) => menu.show(x, "share")} />} /> : null}
          {files.length || kids.length ? null : <Nothing tab={tab} edit={edit} folder={!!folder} onAdd={add.open} />}
          {view.more && !folder ? <Text center tone="muted">{`檔案很多，這裡先列最新的 ${view.files.length} 個；更早的用搜尋找，或打開資料夾看。`}</Text> : null}
          {folder ? null : foot}
        </>
      )}
      {menu.node}
      {add.node}
      {dir ? <FolderMenu folder={dir} folders={folders} who={who} owner={who.id} onClose={() => setDir(null)} /> : null}
      {settings ? <SettingsSheet info={info} zoom={zoom} onZoom={setZoom} onClose={() => setSettings(false)} /> : null}
    </Screen>
  );
}

/** 現在在哪一層；每一段都可以點回去。 */
function Way({ way, hrefOf, root }: { way: readonly LockerFolder[]; hrefOf: (id: string) => string; root: string }) {
  const { c } = useTheme();
  const at = [{ id: "", name: root }, ...way];
  return (
    <View role="navigation" aria-label="目前位置" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
      {at.map((d, i) => {
        const last = i === at.length - 1;
        return (
          <View key={d.id || "root"} style={{ flexDirection: "row", alignItems: "center", maxWidth: "100%" }}>
            {i ? <Icon name="chevron-forward" size={16} color={c.textMuted} /> : null}
            <Press squeeze="none" label={last ? d.name : `回到${d.name}`} disabled={last} onPress={() => go(hrefOf(d.id), "back")} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 5, flexShrink: 1 }}>
              <Text lines={1} bold={last} tone={last ? "default" : "accent"}>
                {d.name}
              </Text>
            </Press>
          </View>
        );
      })}
    </View>
  );
}
const WHAT: Record<Tab, string> = { all: "檔案", photo: "照片", video: "影片", audio: "音檔", link: "連結", doc: "檔案" };
function Nothing({ tab, edit, folder, onAdd }: { tab: Tab; edit: boolean; folder: boolean; onAdd: () => void }) {
  const what = WHAT[tab];
  if (!edit) return <EmptyState icon="folder-open-outline" title={`這裡沒有你看得到的${what}`} />;
  return <EmptyState icon="cloud-upload-outline" title={folder ? `這個資料夾還沒有${what}` : `還沒有${what}`} body="照片、影片、檔案、連結都可以放進來，永久保存，隨時找得到、分享得出去。" action={<Button icon="add" label="放檔案進來" onPress={onAdd} />} />;
}

/** 一批檔案：分類、排序、圖片格或一列一列、選好幾個一起整理。首頁的搜尋、標籤頁、資料夾都用這一份。 */
import { type ReactNode, useCallback, useState } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { useLayer, useStay } from "@kit/layers";
import { kv } from "@kit/store";
import { useRoom, useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, ErrorView, flashText, fullUrl, HoldBar, List, LoadingRow, Menu, shareIcon, shareLink, SkeletonRows, Text, SwitchRow } from "@kit/ui";
import { DEPOT_SORTS, DEPOT_TYPES, type DepotFile, type DepotFiles, type DepotSort, type DepotType } from "@shared/depot.ts";
import type { LockerFolder } from "@shared/locker.ts";
import { pathOf } from "../admin/files/part.ts";
import { dropFiles } from "./acts.ts";
import { FileCard, FileLine } from "./cards.tsx";
import { LookBar } from "../find/gallery.tsx";
import { type Look, rowColumns, useLook, useZoom } from "../find/look-pick.ts";
import { deskWhy, MANY } from "./core.ts";
import { useDesk, type What } from "./file-sheet.tsx";

const SORT = "depot:sort";
const firstSort = (): DepotSort => DEPOT_SORTS.find((s) => s.key === kv.get(SORT))?.key ?? "new";
const SHARE_MAX = 20;
type Of = { tag?: string; folder?: string; q?: string };
type Opt = { edit: boolean; folders: readonly LockerFolder[]; /** 一開始只看哪一類。 */ type?: DepotType; empty?: ReactNode };
export type Shelf = { body: ReactNode; /** 選了檔案以後，頁面最下面那一排。 */ footer: ReactNode; first?: DepotFiles; url: string; fail: ReturnType<typeof useMore>["fail"]; reload: () => Promise<void> };

export function useFiles(of: Of, { edit, folders, type: born = "all", empty }: Opt): Shelf {
  const { sp } = useTheme();
  const room = useRoom("wide");
  const [type, setType] = useStay<DepotType>("type", born);
  const [sort, setSortNow] = useState(firstSort);
  const [sorted, setSorted] = useState(false);
  const [look, setLook] = useLook<Look>("files", "grid");
  const list = look === "rows";
  const zoom = useZoom("files", room, sp(178));
  const [picked, setPicked] = useState<ReadonlyMap<string, DepotFile> | null>(null);
  const [nasOnly, setNasOnly] = useStay("nas", false);
  const stop = useCallback(() => setPicked(null), []);
  useLayer(!!picked, stop);
  // 搜尋的結果先照「像不像」排；自己選了排法才照選的。
  const url = withQuery("/depot/files", { tag: of.tag, folder: of.folder, q: of.q, type: type === "all" ? undefined : type, sort: of.q && !sorted ? undefined : sort, src: nasOnly ? "nas" : undefined });
  const { items, first: page, more, loadingMore, loading, fail, reload } = useMore<DepotFile, DepotFiles>(url, { fresh: 60 });
  // 換一種看的時候，上面那幾顆留著不要閃。
  const [kept, setKept] = useState<DepotFiles | undefined>(page);
  if (page && page !== kept) setKept(page);
  const first = page ?? kept;
  const desk = useDesk({ edit, folders, onDone: stop });
  const show = desk.show;

  const onPick = useCallback((f: DepotFile) => {
    setPicked((old) => {
      const next = new Map(old);
      if (!next.delete(f.id)) {
        if (next.size >= MANY) flashText(`一次最多選 ${MANY} 個`);
        else next.set(f.id, f);
      }
      return next;
    });
  }, []);
  const onMore = useCallback((f: DepotFile) => show([f]), [show]);
  const setSort = (s: DepotSort) => {
    kv.set(SORT, s);
    setSortNow(s);
    setSorted(true);
  };
  const types = DEPOT_TYPES.filter((t) => t.key === type || (first?.types[t.key] ?? 0) > 0);
  const per = list ? rowColumns(room) : zoom.per;
  const gap = list ? 14 : room < 600 ? 10 : 14;
  const w = Math.floor((room - gap * (per - 1)) / per);
  const chosen = picked ? [...picked.values()] : [];

  const bar = picked ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 48 }}>
      <Button size="small" variant="cancel" label="取消" onPress={stop} />
      <Text center bold style={{ flex: 1 }}>{`已選 ${picked.size} 個`}</Text>
      <Button size="small" variant="secondary" label="全選" onPress={() => setPicked(new Map(items.slice(0, MANY).map((f) => [f.id, f])))} />
    </View>
  ) : (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 44 }}>
      <Text tone="muted" lines={1} style={{ flex: 1 }}>
        {of.q && first?.how === "near" ? "沒有完全符合的，這些比較接近" : of.q && !sorted ? "最像的在前面" : DEPOT_SORTS.find((s) => s.key === sort)!.label}
      </Text>
      {edit ? <Button size="small" variant="ghost" label="選取" onPress={() => setPicked(new Map())} /> : null}
      <Menu icon="swap-vertical" label="排序" items={DEPOT_SORTS.map((s) => ({ label: s.label, icon: s.key === sort ? "checkmark" : undefined, onPress: () => setSort(s.key) }))} />
    </View>
  );
  const body = (
    <View style={{ gap: sp(10) }}>
      {types.length > 2 ? <Chips scroll value={type} onChange={setType} options={types.map((t) => ({ key: t.key, label: t.label, count: first?.types[t.key] ?? 0 }))} /> : null}
      {first?.nas || nasOnly ? <SwitchRow label="只看 NAS 的影片" sub={`只有你看得到這一格${first?.nas ? `・${first.nas} 個` : ""}`} value={nasOnly} onChange={setNasOnly} /> : null}
      <LookBar look={look} setLook={setLook} zoom={zoom} />
      {first ? bar : null}
      {loading ? (
        <SkeletonRows count={5} picture />
      ) : fail && !page ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <List
          key={list ? "list" : `grid${per}`}
          items={items}
          keyOf={(f) => f.id}
          columns={per}
          gap={gap}
          rowHeight={list ? 82 : Math.round(w * 0.75) + 100}
          more={more}
          empty={empty ?? <EmptyState compact icon="folder-open-outline" title={of.q ? `找不到「${of.q}」` : "這裡還沒有檔案"} body={of.q ? "換個說法，或只打一兩個字試試看。" : undefined} />}
          render={(f) => {
            const p = { f, w, picked: picked ? picked.has(f.id) : undefined, onPick, onMore, hold: edit };
            return list ? <FileLine {...p} /> : <FileCard {...p} />;
          }}
        />
      )}
      {loadingMore ? <LoadingRow /> : null}
      {desk.node}
    </View>
  );
  return { body, footer: picked ? <Bar files={chosen} show={(what) => show(chosen, what)} onDone={stop} /> : undefined, first, url, fail, reload };
}

/** 選好以後可以做的事。課程裡的檔案只能貼標籤、搬資料夾、分享；其他的要到那一堂改。 */
function Bar({ files, show, onDone }: { files: readonly DepotFile[]; show: (what: What) => void; onDone: () => void }) {
  const none = files.length ? undefined : "先點要整理的檔案";
  const share = async () => {
    const say = files.map((f) => [f.name, fullUrl(pathOf(f))] as const);
    const text = say.map(([name, url], i) => (i < say.length - 1 ? `${name}\n${url}\n` : name)).join("\n");
    if (await shareLink({ title: `${files.length} 個檔案（寰宇行動大學）`, text, url: say.at(-1)![1] })) onDone();
  };
  return (
    <HoldBar
      items={[
        { key: "tags", icon: "pricetag-outline", label: "標籤", why: none, act: () => show("tags") },
        { key: "move", icon: "folder-open-outline", label: "搬移", why: none, act: () => show("move") },
        { key: "level", icon: "eye-outline", label: "誰看得到", why: none ?? deskWhy("level", files), act: () => show("level") },
        { key: "save", icon: "download-outline", label: "誰可下載", why: none ?? deskWhy("save", files), act: () => show("save") },
        { key: "share", icon: shareIcon(), label: "分享", why: none ?? (files.length > SHARE_MAX ? `一次最多分享 ${SHARE_MAX} 個` : undefined), act: () => void share() },
        { key: "delete", icon: "trash-outline", label: "刪除", danger: true, why: none ?? deskWhy("delete", files), act: () => void dropFiles(files).then((ok) => ok && onDone()) },
      ]}
    />
  );
}

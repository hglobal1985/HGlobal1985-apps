/**
 * 檔案的「⋯」選單，和它打開的每一個小面板；整櫃和檔案頁共用。每一項永遠都在，不能用的灰色、按了說原因。
 *   const menu = useFileMenu({ who, edit, menu, fixed, folders });
 *   menu.show(file)；menu.show(file, "level")；最後畫 {menu.node}
 */
import { type ReactNode, useCallback, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useViewer } from "@kit/session";
import { Button, flashFail, HoldMenu, type IconName, shareIcon, Text } from "@kit/ui";
import { fileKind } from "@shared/links.ts";
import { cleanMenu, FILE_NAME, LOCKER_MENU_TEXT, levelWord, type LockerFile, type LockerFilePage, type LockerFolder, type LockerLevel, type LockerOptions, type LockerView, type LockerWho } from "@shared/locker.ts";
import { saveUrl } from "../files/save";
import { AddSheet } from "../lists/add.tsx";
import { ShareSheet } from "../share/share-button.tsx";
import { addFolder, moveTo, ofPath, pagePath, remove, rename, setLevel } from "./acts.ts";
import { filePath, menuWhy, sharePath } from "./core.ts";
import { type LevelPick, LevelSheet } from "./level-sheet.tsx";
import { MoveSheet } from "./move-sheet.tsx";
import { NameSheet } from "./name-sheet.tsx";
import { PublishSheet } from "./publish-sheet.tsx";

type Key = keyof typeof LOCKER_MENU_TEXT;
const ICON: Record<Key, IconName> = {
  open: "play-circle-outline", page: "document-text-outline", transcript: "reader-outline", share: shareIcon(), list: "ph-bookmark-simple", download: "download-outline", level: "eye-outline", rename: "create-outline", move: "folder-open-outline", delete: "trash-outline",
  edm: "image-outline", schedule: "calendar-outline",
};
export type Host = {
  who: Pick<LockerWho, "id" | "name" | "code">;
  edit: boolean;
  menu?: readonly string[];
  /** 寰宇系統創辦人的檔案，誰看得到是固定的。 */
  fixed?: boolean;
  folders?: readonly LockerFolder[];
  picks?: readonly LevelPick[];
  /** 就在檔案頁上：「開啟」直接在這一頁做，不用換頁。 */
  onOpen?: () => void;
  /** 刪掉以後（檔案頁要退回去）。 */
  onGone?: () => void;
};
type What = "menu" | "share" | "list" | "level" | "rename" | "move" | "edm" | "schedule";
export function useFileMenu(host: Host): { show: (file: LockerFile, what?: What) => void; node: ReactNode } {
  const [at, setAt] = useState<{ file: LockerFile; what: What } | null>(null);
  const show = useCallback((file: LockerFile, what: What = "menu") => setAt({ file, what }), []);
  return { show, node: at ? <Open {...at} host={host} show={show} onClose={() => setAt(null)} /> : null };
}

function Open({ file: f, what, host, show, onClose }: { file: LockerFile; what: What; host: Host; show: (file: LockerFile, what: What) => void; onClose: () => void }) {
  const owner = f.owner || host.who.id;
  if (what === "menu") return <Menu file={f} host={host} show={show} onClose={onClose} />;
  if (what === "share") return <ShareFile file={f} code={host.who.code} edit={host.edit} owner={owner} onClose={onClose} />;
  if (what === "list") return <AddSheet what={{ kind: "file", id: f.id }} title={f.name} onClose={onClose} />;
  if (what === "level") return <LevelSheet title="誰看得到" sub={f.name} now={{ level: f.level }} from={{ file: f.id }} picks={host.picks} onPick={(to) => void setLevel(owner, [f], to)} onClose={onClose} />;
  if (what === "rename") return <NameSheet title="重新命名" label="名稱" first={f.name} max={FILE_NAME} onSave={(name) => rename(owner, f, name)} onClose={onClose} />;
  if (what === "move") return <MoveFiles owner={owner} files={[f]} folders={host.folders} onClose={onClose} />;
  return <PublishSheet kind={what === "edm" ? "poster" : "schedule"} file={f} onClose={onClose} />;
}

/** 搬到資料夾；檔案頁沒有資料夾清單，打開時才問。 */
export function MoveFiles({ owner, files, folders, onDone, onClose }: { owner: string; files: readonly LockerFile[]; folders?: readonly LockerFolder[]; onDone?: () => void; onClose: () => void }) {
  const { data } = useApi<LockerView>(folders ? null : ofPath(owner), { fresh: 60 });
  const same = new Set(files.map((f) => f.folder)).size === 1 ? files[0]!.folder : undefined;
  return (
    <MoveSheet
      title={files.length > 1 ? `把 ${files.length} 個檔案搬到` : "搬到資料夾"}
      folders={folders ?? data?.folders ?? []}
      at={same}
      onPick={(to) => void moveTo(owner, files, to).then(onDone)}
      onNew={async (name) => (await addFolder(owner, name, ""))?.id ?? null}
      onClose={onClose}
    />
  );
}
/** 分享一個檔案；別人打不開的時候先說，可以順手改成「有連結的人」。 */
export function ShareFile({ file: f, code, edit, owner, onClose }: { file: LockerFile; code: string | null; edit: boolean; owner: string; onClose: () => void }) {
  const [level, setNow] = useState(f.level);
  const shut = level === "private" || (level === "custom" && edit);
  return (
    <ShareSheet title={`${f.name}（寰宇行動大學）`} url={sharePath(f, code)} onClose={onClose}>
      {shut && edit ? (
        <View style={{ gap: 8 }}>
          <Text center tone="muted">{`現在是「${levelWord(f).title}」，${level === "private" ? "別人打不開這個連結" : "只有你指定的人打得開"}。`}</Text>
          <Button variant="secondary" icon="link-outline" label="改成有連結的人都看得到" onPress={() => (setNow("link"), void setLevel(owner, [f], { level: "link" }))} />
        </View>
      ) : null}
    </ShareSheet>
  );
}

function Menu({ file: f, host, show, onClose }: { file: LockerFile; host: Host; show: (file: LockerFile, what: What) => void; onClose: () => void }) {
  const viewer = useViewer();
  const { data } = useApi<LockerFilePage>(pagePath(f.id), { fresh: 60 });
  const image = f.kind === "image";
  const { data: more } = useApi<LockerOptions>(image && viewer ? "/locker/options" : null, { fresh: 600 });
  const why = (k: Key): string | undefined => {
    if (k === "download" && !data) return "讀取中，請再按一次";
    if (k === "page" && host.onOpen) return "現在就在這一頁";
    if ((k === "edm" || k === "schedule") && image && viewer && !more) return "讀取中，請再按一次";
    return menuWhy(k, { file: f, edit: host.edit, download: data?.download ?? null, shut: data?.save?.title, member: !!viewer, fixed: !!host.fixed, desks: more?.desks.length ?? 0 });
  };
  const run = (k: Key) => {
    if (k === "download") return void saveUrl({ url: data!.download!, name: f.name, type: data!.mime, size: f.bytes }).catch(flashFail);
    if (k === "open") return host.onOpen ? host.onOpen() : go(`${filePath(f.id)}?go=1`);
    if (k === "page") return go(filePath(f.id));
    if (k === "transcript") return go(`${filePath(f.id)}?tab=speech`, host.onOpen ? "replace" : "push");
    if (k === "delete") return void remove(f.owner || host.who.id, [f]).then(host.onGone);
    show(f, k);
  };
  const keys = (cleanMenu(host.menu) as Key[]).filter((k) => k !== "transcript" || host.edit || data?.words);
  return (
    <HoldMenu
      title={f.name}
      subtitle={`${fileKind(f.kind).label}・${levelWord(f).title}`}
      items={keys.map((k) => ({ key: k, label: LOCKER_MENU_TEXT[k], icon: ICON[k], why: why(k), danger: k === "delete", stay: k === "download", act: () => run(k) }))}
      onClose={onClose}
    />
  );
}

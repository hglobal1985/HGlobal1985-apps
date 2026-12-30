/** 資料夾的「⋯」：加一層、誰看得到、改名、網址名稱、搬移、分享、刪除。 */
import { useState } from "react";
import { BottomSheet, shareIcon, SheetRow, useSheetDismiss } from "@kit/ui";
import { FOLDER_DEPTH, FOLDER_NAME, levelWord, type LockerFolder, type LockerLevel, type LockerWho } from "@shared/locker.ts";
import { ShareSheet } from "../share/share-button.tsx";
import { addFolder, dropFolder, editFolder, setFolderLevel } from "./acts.ts";
import { isChatFolder, lockerPath, under, wayTo } from "./core.ts";
import { type LevelPick, LevelSheet } from "./level-sheet.tsx";
import { MoveSheet } from "./move-sheet.tsx";
import { NameSheet } from "./name-sheet.tsx";

type Props = { folder: LockerFolder; folders: readonly LockerFolder[]; who?: LockerWho; owner: string; /** 分享出去的網址；預設是「會員編號/LINE/資料夾」。 */ url?: string; picks?: readonly LevelPick[]; onClose: () => void };
type What = "menu" | "child" | "level" | "name" | "slug" | "move" | "share";
export function FolderMenu({ folder: d, folders, who, owner, url, picks, onClose }: Props) {
  const [what, setWhat] = useState<What>("menu");
  if (what === "child") return <NameSheet title="新增資料夾" label="資料夾名稱" max={FOLDER_NAME} hint={`放在「${d.name}」裡面`} onSave={async (name) => !!(await addFolder(owner, name, d.id))} onClose={onClose} />;
  if (what === "level") return <LevelSheet title="誰看得到" sub={`「${d.name}」和裡面的每一層、每一個檔案一起改`} now={{ level: d.level }} from={{ folder: d.id }} picks={picks} onPick={(to) => void setFolderLevel(owner, d, to)} onClose={onClose} />;
  if (what === "name") return <NameSheet title="重新命名" label="資料夾名稱" first={d.name} max={FOLDER_NAME} onSave={(name) => editFolder(owner, d, { name })} onClose={onClose} />;
  if (what === "slug") return <NameSheet title="網址名稱" label="網址最後面的名稱" first={d.slug === d.name ? "" : d.slug} blank max={FOLDER_NAME} hint="空白＝直接用資料夾的名稱。改了以後，用舊網址分享出去的連結會打不開。" onSave={(slug) => editFolder(owner, d, { slug })} onClose={onClose} />;
  if (what === "move") return <MoveSheet title={`把「${d.name}」搬到`} folders={folders} at={d.parent} not={under(folders, d.id)} root="最外層" onPick={(parent) => void editFolder(owner, d, { parent })} onClose={onClose} />;
  if (what === "share") return <ShareSheet title={`${d.name}（寰宇行動大學）`} url={url ?? (who ? lockerPath(who, folders, d.id) : "/files")} onClose={onClose} />;
  return (
    <BottomSheet title={d.name} subtitle={`${d.n} 個檔案・${levelWord(d).title}`} onClose={onClose}>
      <Rows folder={d} depth={wayTo(folders, d.id).length} owner={owner} next={setWhat} />
    </BottomSheet>
  );
}
function Rows({ folder: d, depth, owner, next }: { folder: LockerFolder; depth: number; owner: string; next: (w: What) => void }) {
  const close = useSheetDismiss();
  const chat = isChatFolder(d.id);
  const no = chat ? "「聊天檔案」固定是私密，不能改也不能刪；裡面的檔案可以單獨改權限、分享或搬出來。" : undefined;
  return (
    <>
      <SheetRow icon={shareIcon()} title="分享" onPress={() => next("share")} />
      <SheetRow icon="add-circle-outline" title="裡面再開一個資料夾" onPress={() => next("child")} disabled={chat || depth >= FOLDER_DEPTH} why={chat ? no : `最多 ${FOLDER_DEPTH} 層`} />
      <SheetRow icon="eye-outline" title="誰看得到" subtitle={no ?? "裡面的每一層、每一個檔案一起改"} onPress={() => next("level")} disabled={chat} why={no} />
      <SheetRow icon="create-outline" title="重新命名" onPress={() => next("name")} disabled={chat} why={no} />
      <SheetRow icon="link-outline" title="網址名稱" onPress={() => next("slug")} disabled={chat} why={no} />
      <SheetRow icon="folder-open-outline" title="搬到別的資料夾" onPress={() => next("move")} disabled={chat} why={no} />
      <SheetRow icon="trash-outline" title="刪除資料夾" subtitle="裡面的檔案不會刪掉，會往上搬一層" danger onPress={() => close(() => void dropFolder(owner, d))} disabled={chat} why={no} />
    </>
  );
}

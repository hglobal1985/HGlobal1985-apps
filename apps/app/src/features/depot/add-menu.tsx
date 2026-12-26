/** 檔案庫的「＋」：放檔案、加連結、開資料夾。 */
import { type ReactNode, useState } from "react";
import { BottomSheet, type Picked, pickFiles, SheetRow, useSheetDismiss } from "@kit/ui";
import { DEPOT } from "@shared/depot.ts";
import { FOLDER_DEPTH, FOLDER_NAME, type LockerFolder } from "@shared/locker.ts";
import { addFolder } from "../locker/acts.ts";
import { NameSheet } from "../locker/name-sheet.tsx";
import { PutSheet } from "./put-sheet.tsx";

type What = "menu" | "link" | "folder" | { files: Picked[] };
type Here = { folder: string; folders: readonly LockerFolder[]; tag?: number };
export function usePut({ folder, folders, tag }: Here): { open: () => void; node: ReactNode } {
  const [what, setWhat] = useState<What | null>(null);
  const close = () => setWhat(null);
  const node =
    what === "menu" ? (
      <BottomSheet title="放東西進來" subtitle="傳檔案的時候可以繼續逛別的頁面" onClose={close}>
        <Rows next={setWhat} deep={folder ? depthOf(folders, folder) : 0} />
      </BottomSheet>
    ) : what === "folder" ? (
      <NameSheet title="新增資料夾" label="資料夾名稱" max={FOLDER_NAME} onSave={async (name) => !!(await addFolder(DEPOT, name, folder))} onClose={close} />
    ) : what ? (
      <PutSheet files={what === "link" ? undefined : what.files} folder={folder} folders={folders} tag={tag} onClose={close} />
    ) : null;
  return { open: () => setWhat("menu"), node };
}
const depthOf = (all: readonly LockerFolder[], id: string): number => {
  const up = all.find((d) => d.id === id)?.parent;
  return up ? 1 + depthOf(all, up) : 1;
};
function Rows({ next, deep }: { next: (w: What) => void; deep: number }) {
  const close = useSheetDismiss();
  const pick = async (o: Parameters<typeof pickFiles>[0]) => {
    const files = await pickFiles({ many: true, ...o });
    if (files.length) close(() => next({ files: files.slice(0, 200) }));
  };
  return (
    <>
      <SheetRow icon="document-outline" title="檔案" subtitle="簡報、PDF、Word、Excel、圖片、影片，可以一次選很多個" onPress={() => void pick({})} />
      <SheetRow icon="link-outline" title="連結" subtitle="網頁、YouTube、雲端硬碟…" onPress={() => next("link")} />
      <SheetRow icon="folder-outline" title="資料夾" disabled={deep >= FOLDER_DEPTH} why={deep >= FOLDER_DEPTH ? `最多 ${FOLDER_DEPTH} 層` : undefined} onPress={() => next("folder")} />
    </>
  );
}

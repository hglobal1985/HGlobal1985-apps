/** 搬到哪個資料夾：全部資料夾照樣子排好，按了就搬；也可以直接開一個新的。 */
import { useState } from "react";
import { BottomSheet, SheetRow, useSheetDismiss } from "@kit/ui";
import { FOLDER_NAME, levelText, type LockerFolder } from "@shared/locker.ts";
import { isChatFolder, treeOf } from "./core.ts";
import { NameSheet } from "./name-sheet.tsx";

type Props = {
  title: string;
  folders: readonly LockerFolder[];
  /** 現在放在哪裡（打勾）；好幾個檔案放在不同地方就不給。 */
  at?: string;
  /** 不能搬進去的（搬資料夾時：自己和自己底下的）。 */
  not?: ReadonlySet<string>;
  root?: string;
  onPick: (folder: string) => void;
  /** 開一個新資料夾，回它的編號；做不到回 null。 */
  onNew?: (name: string) => Promise<string | null>;
  onClose: () => void;
};
export function MoveSheet(p: Props) {
  return (
    <BottomSheet title={p.title} onClose={p.onClose}>
      <Inside {...p} />
    </BottomSheet>
  );
}
function Inside({ folders, at, not, root = "最外層（不放資料夾）", onPick, onNew }: Props) {
  const close = useSheetDismiss();
  const [naming, setNaming] = useState(false);
  const pick = (id: string) => close(() => id !== at && onPick(id));
  return (
    <>
      <SheetRow icon="home-outline" title={root} selected={at === ""} onPress={() => pick("")} />
      {treeOf(folders).map(({ folder: d, deep }) => {
        const why = not?.has(d.id) ? "不能搬進自己裡面" : isChatFolder(d.id) ? "「聊天檔案」只放聊天傳過的檔案" : undefined;
        return <SheetRow key={d.id} icon="folder-outline" title={`${"　".repeat(deep)}${d.name}`} subtitle={`${d.n} 個・${levelText(d.level).short}`} selected={at === d.id} disabled={!!why} why={why} onPress={() => pick(d.id)} />;
      })}
      {onNew ? <SheetRow icon="add-circle-outline" title="新增資料夾" onPress={() => setNaming(true)} /> : null}
      {naming ? (
        <NameSheet
          title="新增資料夾"
          label="資料夾名稱"
          max={FOLDER_NAME}
          onClose={() => setNaming(false)}
          onSave={async (name) => {
            const id = await onNew!(name);
            if (id) pick(id);
            return !!id;
          }}
        />
      ) : null}
    </>
  );
}

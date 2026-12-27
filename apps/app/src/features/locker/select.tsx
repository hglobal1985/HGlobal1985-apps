/** 選好幾個檔案以後可以做的事：誰看得到、搬移、剪下、分享、改名、刪除。放在頁面最下面。 */
import { useState } from "react";
import { View } from "react-native";
import { createStore } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Button, flashText, fullUrl, Icon, type IconName, Press, shareIcon, shareLink, Text } from "@kit/ui";
import { FILE_NAME, type LockerFile, type LockerFolder, type LockerInfo } from "@shared/locker.ts";
import { moveTo, remove, rename, setLevel } from "./acts.ts";
import { sharePath } from "./core.ts";
import { MoveFiles, ShareFile } from "./file-menu.tsx";
import { LevelSheet } from "./level-sheet.tsx";
import { NameSheet } from "./name-sheet.tsx";

/** 剪下來、等著貼到別的資料夾的檔案（換資料夾是換一頁，所以放在外面）。 */
export const cut = createStore<{ owner: string; files: LockerFile[] } | null>(null);
const SHARE_MAX = 20;

type What = "level" | "move" | "share" | "name" | null;
export function SelectBar({ info, folders, files, onDone }: { info: LockerInfo; folders: readonly LockerFolder[]; files: readonly LockerFile[]; onDone: () => void }) {
  const [what, setWhat] = useState<What>(null);
  const owner = info.who.id;
  const none = files.length ? undefined : "先點要整理的檔案";
  const share = async () => {
    if (files.length === 1) return setWhat("share");
    // 一個一個「名稱＋網址」；最後一個的網址由分享那邊接上去。
    const say = files.map((f) => [f.name, fullUrl(sharePath(f, info.who.code))] as const);
    const text = say.map(([name, url], i) => (i < say.length - 1 ? `${name}\n${url}\n` : name)).join("\n");
    if (await shareLink({ title: `${files.length} 個檔案（寰宇行動大學）`, text, url: say.at(-1)![1] })) onDone();
  };
  const acts: { icon: IconName; label: string; run: () => void; why?: string; danger?: boolean }[] = [
    { icon: "eye-outline", label: "誰看得到", why: none ?? (info.fixed ? "寰宇系統創辦人的檔案固定「寰宇白金以上」" : undefined), run: () => setWhat("level") },
    { icon: "folder-open-outline", label: "搬移", why: none, run: () => setWhat("move") },
    { icon: "cut-outline", label: "剪下", why: none, run: () => (cut.set({ owner, files: [...files] }), onDone(), flashText(`已剪下 ${files.length} 個，進到要放的資料夾再按「貼到這裡」`)) },
    { icon: shareIcon(), label: "分享", why: none ?? (files.length > SHARE_MAX ? `一次最多分享 ${SHARE_MAX} 個` : undefined), run: () => void share() },
    { icon: "create-outline", label: "改名", why: none ?? (files.length > 1 ? "一次只能改一個檔案的名稱" : undefined), run: () => setWhat("name") },
    { icon: "trash-outline", label: "刪除", why: none, danger: true, run: () => (void remove(owner, files), onDone()) },
  ];
  const close = () => setWhat(null);
  const first = files[0];
  return (
    <View style={{ flexDirection: "row" }}>
      {acts.map((a) => (
        <Act key={a.label} {...a} />
      ))}
      {what === "level" ? <LevelSheet title={`這 ${files.length} 個檔案誰看得到？`} now={{ level: new Set(files.map((f) => f.level)).size === 1 ? first!.level : null }} from={files.length === 1 ? { file: first!.id } : undefined} onPick={(to) => (void setLevel(owner, files, to), onDone())} onClose={close} /> : null}
      {what === "move" ? <MoveFiles owner={owner} files={files} folders={folders} onDone={onDone} onClose={close} /> : null}
      {what === "share" && first ? <ShareFile file={first} code={info.who.code} edit owner={owner} onClose={close} /> : null}
      {what === "name" && first ? <NameSheet title="重新命名" label="名稱" first={first.name} max={FILE_NAME} onSave={(name) => rename(owner, first, name).then(onDone)} onClose={close} /> : null}
    </View>
  );
}
export function Act({ icon, label, run, why, danger }: { icon: IconName; label: string; run: () => void; why?: string; danger?: boolean }) {
  const { c } = useTheme();
  const color = why ? c.textMuted : danger ? c.danger : c.accentText;
  return (
    <Press label={label} aria-disabled={!!why} onPress={() => (why ? flashText(why) : run())} style={{ flex: 1, minWidth: 0, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 2, opacity: why ? 0.5 : 1 }}>
      <Icon name={icon} size={23} color={color} fixed />
      <Text fixed lines={1} style={{ fontSize: 12, lineHeight: 16, color }}>
        {label}
      </Text>
    </Press>
  );
}
/** 剪下以後，每個資料夾最下面都有「貼到這裡」。 */
export function PasteBar({ owner, folder }: { owner: string; folder: string }) {
  const now = cut.use();
  if (!now || now.owner !== owner) return null;
  const here = now.files.every((f) => f.folder === folder);
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button variant="cancel" label="取消" onPress={() => cut.set(null)} />
      <View style={{ flex: 1 }}>
        <Button fullWidth icon="clipboard-outline" label={`把 ${now.files.length} 個貼到這裡`} disabled={here} why={here ? "這些檔案本來就在這裡，先進到要放的資料夾" : undefined} onPress={() => (void moveTo(owner, now.files, folder), cut.set(null))} />
      </View>
    </View>
  );
}

/** 把檔案或連結放進檔案庫：一次說好標籤、資料夾、誰看得到，按「開始」就在背後傳。 */
import { useMemo, useState } from "react";
import { useViewer } from "@kit/session";
import { Button, EditSheet, Field, flashText, Fold, FormBlock, pasteText, type Picked, Select, SheetRow, Text } from "@kit/ui";
import { httpsUrl } from "@shared/links.ts";
import { type LevelChoice, levelWord, justMembers, type LockerFolder } from "@shared/locker.ts";
import { treeOf } from "../locker/core.ts";
import { LevelSheet } from "../locker/level-sheet.tsx";
import { addFiles, addLink } from "./acts.ts";
import { hintsOf } from "./core.ts";
import { TagPicker, useTags } from "./tag-picker.tsx";

/** 檔案庫沒有「有連結的人」和「我的團隊」；平常是所有會員。 */
export const DEPOT_LEVELS = ["all", "public", "private"] as const;
const nameOf = (to: LevelChoice): string => levelWord({ level: to.level, ...(justMembers(to.rule) ? { all: true as const } : {}) }).title;
type Props = { /** 沒給就是加一個連結。 */ files?: readonly Picked[]; folder: string; folders: readonly LockerFolder[]; /** 從標籤頁放的：先貼上那一個。 */ tag?: number; onClose: () => void };
export function PutSheet({ files, folder: here, folders, tag, onClose }: Props) {
  const fixed = !!useViewer()?.founder;
  const all = useTags().data?.items;
  const hints = useMemo(() => hintsOf((files ?? []).map((f) => f.name), all ?? []), [files, all]);
  const first = [...new Set([...(tag ? [tag] : []), ...(files?.length === 1 ? hints : [])])];
  const [mine, setTags] = useState<number[] | null>(null);
  const tags = mine ?? first;
  const [folder, setFolder] = useState(here);
  const [to, setTo] = useState<LevelChoice | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const link = !files;
  const why = link && !httpsUrl(url.trim()) ? (url.trim() ? "網址格式不正確，請複製完整的網址" : "先貼上網址") : undefined;
  const inside = folders.find((d) => d.id === folder);
  const says = fixed ? "寰宇創辦人的檔案固定「寰宇白金以上」" : to ? nameOf(to) : inside ? `和資料夾一樣：${levelWord(inside).title}` : "所有會員";
  const save = async () => {
    const at = { folder, to, tags, note: note.trim() };
    if (link) return addLink(url.trim(), name.trim(), at);
    void addFiles(files, at, all ?? []);
    return true;
  };
  const paste = async () => {
    const text = await pasteText();
    if (text) setUrl(/https?:\/\/\S+/.exec(text)?.[0] ?? text.trim());
    else flashText("讀不到剪貼簿，請長按網址欄選「貼上」");
  };
  return (
    <EditSheet title={link ? "加一個連結" : files.length > 1 ? `放 ${files.length} 個檔案進來` : "放檔案進來"} subtitle={link ? undefined : files.map((f) => f.name).slice(0, 3).join("、") + (files.length > 3 ? "…" : "")} always dirty={link ? !!url.trim() : true} saveLabel={link ? "加入" : "開始傳"} why={why} onSave={save} onClose={onClose}>
      {link ? (
        <FormBlock>
          <Field label="網址" kind="url" value={url} onChange={setUrl} placeholder="https://" autoFocus clearable />
          <Button variant="secondary" icon="clipboard-outline" label="貼上剛才複製的網址" onPress={() => void paste()} />
          <Field label="名稱" value={name} onChange={setName} placeholder="空白＝用那一頁的標題" max={120} clearable />
        </FormBlock>
      ) : null}
      <FormBlock title="標籤">
        <TagPicker value={tags} onChange={setTags} hints={hints} />
        {files && files.length > 1 && hints.length ? (
          <Text variant="caption" tone="muted">
            檔名裡寫到品牌的，會自動貼上那個品牌。
          </Text>
        ) : null}
      </FormBlock>
      <FormBlock>
        <SheetRow icon="eye-outline" title="誰看得到" subtitle={says} chevron disabled={fixed} why={fixed ? says : undefined} onPress={() => setAsking(true)} />
        {folders.length ? <Select label="資料夾" value={folder || "root"} onChange={(k) => setFolder(k === "root" ? "" : k)} options={[{ key: "root", label: "不放資料夾" }, ...treeOf(folders).map((x) => ({ key: x.folder.id, label: `${"　".repeat(x.deep)}${x.folder.name}` }))]} /> : null}
      </FormBlock>
      <Fold title="備註" sub="只有管理員看得到">
        <Field value={note} onChange={setNote} multiline rows={3} max={500} placeholder="例如：客戶版，不要外傳" />
      </Fold>
      {asking ? <LevelSheet title="誰看得到" now={to ?? (inside ? { level: null } : { level: "custom", rule: { members: true } })} picks={DEPOT_LEVELS} onPick={setTo} onClose={() => setAsking(false)} /> : null}
    </EditSheet>
  );
}

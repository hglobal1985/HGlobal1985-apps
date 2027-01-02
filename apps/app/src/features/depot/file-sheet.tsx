/** 一個檔案的「⋯」：去那一堂、分享、下載、收藏；可以整理的人多標籤、資料夾、備註、紀錄…。不能用的灰色、按了說原因。 */
import { type ReactNode, useCallback, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { openOutside } from "@kit/layers";
import { loginSay, useViewer, whyShut } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, EditSheet, ErrorView, Field, type IconName, Section, shareIcon, SheetRow, SkeletonRows, useSheetDismiss } from "@kit/ui";
import type { DepotFile } from "@shared/depot.ts";
import { downloadPicks, type DownloadWho } from "@shared/gate-download.ts";
import { googleExport, googleFile } from "@shared/links.ts";
import { FILE_NAME, type LockerFilePage, type LockerFolder } from "@shared/locker.ts";
import { factsOf, pathOf, times } from "../admin/files/part.ts";
import { AddSheet } from "../lists/add.tsx";
import { LevelSheet } from "../locker/level-sheet.tsx";
import { addFolder } from "../locker/acts.ts";
import { MoveSheet } from "../locker/move-sheet.tsx";
import { NameSheet } from "../locker/name-sheet.tsx";
import { useReplace } from "../locker/replace.tsx";
import { useOptions } from "../studio/parts.tsx";
import { ShareSheet } from "../share/share-button.tsx";
import { AboutSheet } from "./about-sheet.tsx";
import { dropFiles, moveFiles, openFile, rename, saveFile, setCaption, setLevel, setNote, setSaveWho, setTags, shut } from "./acts.ts";
import { maySave } from "../files/save-gate.tsx";
import { commonTags, type DeskKey, deskWhy, diffTags } from "./core.ts";
import { DEPOT_LEVELS } from "./put-sheet.tsx";
import { TagPicker } from "./tag-picker.tsx";

export type What = "menu" | "share" | "list" | "tags" | "move" | "note" | "about" | "level" | "save" | "rename" | "caption";
type Host = { edit: boolean; folders: readonly LockerFolder[]; /** 整理完（多選時要收起來）。 */ onDone?: () => void };
type At = { files: readonly DepotFile[]; what: What };
/** menu.show([檔案])、menu.show(好幾個, "tags")；最後畫 {menu.node}。 */
export function useDesk(host: Host): { show: (files: readonly DepotFile[], what?: What) => void; node: ReactNode } {
  const [at, setAt] = useState<At | null>(null);
  const show = useCallback((files: readonly DepotFile[], what: What = "menu") => setAt({ files, what }), []);
  return { show, node: at?.files.length ? <Open {...at} host={host} show={show} onClose={() => setAt(null)} /> : null };
}

function Open({ files, what, host, show, onClose }: At & { host: Host; show: (files: readonly DepotFile[], what: What) => void; onClose: () => void }) {
  const f = files[0]!;
  const many = files.length > 1;
  const done = host.onDone;
  if (what === "share") return <ShareSheet title={`${f.name}（寰宇行動大學）`} url={pathOf(f)} onClose={onClose} />;
  if (what === "list") return <AddSheet what={f.lesson ? { kind: "lesson", id: f.lesson.id } : { kind: "file", id: f.id }} title={f.lesson?.title ?? f.name} onClose={onClose} />;
  if (what === "tags") return <TagSheet files={files} onDone={done} onClose={onClose} />;
  if (what === "about") return <AboutSheet file={f} onClose={onClose} />;
  if (what === "note") return <NoteSheet file={f} onClose={onClose} />;
  if (what === "caption") return <CaptionSheet file={f} onClose={onClose} />;
  if (what === "save") return <SaveSheet files={files} onDone={done} onClose={onClose} />;
  if (what === "rename") return <NameSheet title="重新命名" label="名稱" first={f.name} max={FILE_NAME} onSave={(name) => rename(f, name)} onClose={onClose} />;
  if (what === "level") return <LevelSheet title={many ? `這 ${files.length} 個檔案誰看得到？` : "誰看得到"} sub={many ? undefined : f.name} now={{ level: many ? null : (f.level ?? null) }} from={many ? undefined : { file: f.id }} picks={DEPOT_LEVELS} onPick={(to) => void setLevel(files, to).then(done)} onClose={onClose} />;
  if (what === "move")
    return (
      <MoveSheet
        title={many ? `把 ${files.length} 個檔案搬到` : "搬到資料夾"}
        folders={host.folders}
        at={new Set(files.map((x) => x.folder)).size === 1 ? f.folder : undefined}
        onPick={(to) => void moveFiles(files, to).then(done)}
        onNew={async (name) => (await addFolder("depot", name, ""))?.id ?? null}
        onClose={onClose}
      />
    );
  return (
    <BottomSheet title={f.name} subtitle={[f.nas ? "來自 NAS" : "", factsOf(f), f.views ? `${times(f.views)} 次點閱` : "", f.downloads ? `${times(f.downloads)} 次下載` : ""].filter(Boolean).join("・")} onClose={onClose}>
      <Rows f={f} edit={host.edit} show={(w) => show([f], w)} />
    </BottomSheet>
  );
}

function Rows({ f, edit, show }: { f: DepotFile; edit: boolean; show: (w: What) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const member = !!useViewer();
  const change = useReplace({ id: f.id, owner: "depot", ...(f.link !== undefined ? { link: f.link } : {}) });
  // Google 雲端的簡報、文件：Google 可以直接變成 PDF 給人下載。
  const pdf = f.lock || !f.link ? null : googleExport(f.link);
  const later = (run: () => void) => () => close(run);
  const desk = (key: DeskKey, icon: IconName, title: string, onPress: () => void, danger?: boolean) => {
    const why = deskWhy(key, [f]);
    return <SheetRow icon={icon} title={title} danger={danger} disabled={!!why} why={why} onPress={onPress} />;
  };
  return (
    <View style={{ gap: sp(14) }}>
      <View>
        <SheetRow icon="open-outline" title="打開" subtitle={f.lock ? whyShut(f.lock) : undefined} onPress={later(() => openFile(f))} />
        {f.lesson ? <SheetRow icon="school-outline" title="去這一堂" subtitle={`《${f.lesson.course}》${f.lesson.title}`} href={f.lesson.path} /> : null}
        <SheetRow icon={shareIcon()} title="分享" onPress={() => show("share")} />
        {pdf ? <SheetRow icon="download-outline" title={googleFile(f.link!)?.kind === "file" ? "下載" : "下載 PDF"} onPress={later(() => void maySave(f.save, () => openFile(f)).then((ok) => ok && openOutside(pdf)))} /> : <SheetRow icon="download-outline" title="下載" disabled={f.link !== undefined} why={f.link !== undefined ? "這是連結，打開就看得到" : undefined} onPress={() => (shut(f) ? undefined : close(() => void saveFile(f)))} />}
        <SheetRow icon="ph-bookmark-simple" title="收藏" disabled={!member} why={member ? undefined : loginSay("登入後就能收藏")} onPress={() => show("list")} />
      </View>
      {edit ? (
        <Section title="整理" look="plain">
          <View>
            <SheetRow icon="pricetag-outline" title="標籤" onPress={() => show("tags")} />
            <SheetRow icon="folder-open-outline" title="搬到資料夾" onPress={() => show("move")} />
            {f.film ? <SheetRow icon="document-text-outline" title="說明" subtitle="改了 NAS 也會跟著改" onPress={() => show("caption")} /> : null}
            <SheetRow icon="chatbox-ellipses-outline" title="備註" subtitle={f.note || "只有管理員看得到"} onPress={() => show("note")} />
            <SheetRow icon="time-outline" title="紀錄" subtitle="誰放的、哪裡在用、以前的版本" onPress={() => show("about")} />
            {desk("level", "eye-outline", "誰看得到", () => show("level"))}
            {desk("save", "download-outline", "誰可以下載", () => show("save"))}
            {desk("rename", "create-outline", "重新命名", () => show("rename"))}
            {desk("replace", "swap-horizontal-outline", change.label, change.start)}
            {desk("delete", "trash-outline", "刪除", later(() => void dropFiles([f])), true)}
          </View>
        </Section>
      ) : null}
      {change.node}
    </View>
  );
}

/** 直接放進來的檔案（含 NAS 影片）：誰可以下載。點了就生效。 */
function SaveSheet({ files, onDone, onClose }: { files: readonly DepotFile[]; onDone?: () => void; onClose: () => void }) {
  const ranks = useOptions()?.ranks ?? [];
  const many = files.length > 1;
  const now = new Set(files.map((x) => x.saveWho ?? "")).size === 1 ? (files[0]!.saveWho ?? "") : null;
  return (
    <BottomSheet title={many ? `這 ${files.length} 個檔案誰可以下載？` : "誰可以下載"} subtitle={many ? undefined : files[0]!.name} onClose={onClose}>
      <SaveRows now={now} picks={[{ key: "", label: "照預設" }, ...downloadPicks(ranks)]} onPick={(who) => void setSaveWho(files, who).then(onDone)} />
    </BottomSheet>
  );
}
function SaveRows({ now, picks, onPick }: { now: string | null; picks: readonly { key: DownloadWho; label: string }[]; onPick: (who: DownloadWho) => void }) {
  const close = useSheetDismiss();
  return (
    <View>
      {picks.map((o) => (
        <SheetRow key={o.key || "default"} title={o.label} selected={now === o.key} subtitle={o.key ? undefined : "NAS 影片照「NAS 影片庫」的設定，其他照全站的設定"} onPress={() => close(() => onPick(o.key))} />
      ))}
    </View>
  );
}
function TagSheet({ files, onDone, onClose }: { files: readonly DepotFile[]; onDone?: () => void; onClose: () => void }) {
  const fixed = commonTags(files.map((f) => ({ tags: f.auto ?? [] })));
  const was = commonTags(files).filter((n) => !fixed.includes(n));
  const [now, setNow] = useState<number[]>(was);
  const d = diffTags(was, now);
  const save = async () => {
    const ok = await setTags(files, d);
    if (ok) onDone?.();
    return !!ok;
  };
  return (
    <EditSheet title="標籤" subtitle={files.length > 1 ? `${files.length} 個檔案一起改；這裡先列出每一個都有的` : files[0]!.name} dirty={d.add.length + d.drop.length > 0} onSave={save} onClose={onClose}>
      <TagPicker value={now} onChange={setNow} fixed={fixed} file={files.length === 1 ? files[0]!.id : undefined} />
    </EditSheet>
  );
}
/** 微信影片的說明：清單裡不帶（太長），打開才拿。 */
function CaptionSheet({ file: f, onClose }: { file: DepotFile; onClose: () => void }) {
  const { data, fail, reload } = useApi<LockerFilePage>(`/locker/files/${f.id}`, { fresh: 0 });
  if (data) return <CaptionEdit file={f} first={data.caption ?? ""} onClose={onClose} />;
  return (
    <BottomSheet title="說明" subtitle={f.name} onClose={onClose}>
      {fail ? <ErrorView fail={fail} onRetry={reload} compact /> : <SkeletonRows />}
    </BottomSheet>
  );
}
function CaptionEdit({ file: f, first, onClose }: { file: DepotFile; first: string; onClose: () => void }) {
  const [was] = useState(first);
  const [text, setText] = useState(was);
  return (
    <EditSheet title="說明" subtitle="NAS 大約十分鐘內跟著改" dirty={text.trim() !== was} onSave={async () => !!(await setCaption(f, text.trim()))} onClose={onClose}>
      <Field value={text} onChange={setText} multiline rows={8} max={5000} autoFocus />
    </EditSheet>
  );
}
function NoteSheet({ file: f, onClose }: { file: DepotFile; onClose: () => void }) {
  const [text, setText] = useState(f.note ?? "");
  return (
    <EditSheet title="備註" subtitle="只有可以整理檔案的人看得到" dirty={text.trim() !== (f.note ?? "")} onSave={async () => !!(await setNote(f, text.trim()))} onClose={onClose}>
      <Field value={text} onChange={setText} multiline rows={4} max={500} autoFocus />
    </EditSheet>
  );
}

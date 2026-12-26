/**
 * 雲端檔案的動作：上傳、改誰看得到、搬移、改名、刪除…都在這裡，畫面只管叫。
 * 先改畫面再送出，失敗自動退回並說明；「我的雲端檔案」「某某的頻道」「檔案頁」三邊存的同一份一起改。
 */
import { api, errorText, mutate, RequestError, refresh } from "@kit/data";
import { flashText, type Picked, undoBar, type UndoInfo } from "@kit/ui";
import { DEPOT } from "@shared/depot.ts";
import { justMembers, type LevelChoice, levelWord, type LockerFile, type LockerFilePage, type LockerFolder, type LockerMine, type LockerView } from "@shared/locker.ts";
import { uploadLater } from "../files/uploads.ts";
import { frameOf } from "./frame";
import { change, dropDir, putIn, recount, takeOut, under } from "./core.ts";

export const MINE = "/locker/me";
export const ofPath = (owner: string): string => `/locker/of/${owner}`;
export const pagePath = (file: string): string => `/locker/files/${file}`;

type Paint = (v: LockerView) => LockerView;
type Done = { undo?: UndoInfo | null };
const shown = (to: LevelChoice) => ({ level: to.level, all: justMembers(to.rule) || undefined }) as const;
/** files＝這幾個檔案的頁面也要改成 to。 */
async function act<T extends Done>(owner: string, paint: Paint, run: () => Promise<T>, files: readonly string[] = [], to: Partial<LockerFile> = {}): Promise<T | null> {
  const sent = run();
  try {
    const [done] = await Promise.all([
      mutate<LockerMine, T>(MINE, (d) => (d.view?.locker.who.id === owner ? { ...d, view: paint(d.view) } : d), () => sent),
      mutate<LockerView, T>(ofPath(owner), paint, () => sent),
      ...files.slice(0, 20).map((id) => mutate<LockerFilePage, T>(pagePath(id), (d) => ({ ...d, file: { ...d.file, ...to } }), () => sent)),
    ]);
    // 檔案庫的清單和雲端檔案不是同一份，改完重新拿。
    const depot = owner === DEPOT ? () => refresh("/depot", "/admin/depot") : undefined;
    void depot?.();
    if (done.undo) undoBar(done.undo, () => (void depot?.(), refresh("/locker/")));
    return done;
  } catch (e) {
    flashText(errorText(e), "bad");
    return null;
  }
}
const setOf = (files: readonly LockerFile[]): Set<string> => new Set(files.map((f) => f.id));
const ids = (files: readonly LockerFile[]): string[] => files.map((f) => f.id);

/** 一次最多送 200 個（伺服器的上限），更多的分批。 */
const MANY = 200;
async function batches(files: readonly LockerFile[], one: (part: LockerFile[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < files.length; i += MANY) if (!(await one(files.slice(i, i + MANY)))) return;
}

export const setLevel = (owner: string, files: readonly LockerFile[], to: LevelChoice): Promise<void> =>
  batches(files, (part) => act(owner, (v) => change(v, setOf(part), { ...shown(to), pending: undefined }), () => api<Done>("POST", "/locker/level", { files: ids(part), ...to, owner }), ids(part), { level: to.level, pending: undefined }));
/** 資料夾：裡面每一層的資料夾和檔案一起改。 */
export function setFolderLevel(owner: string, folder: LockerFolder, to: LevelChoice): Promise<unknown> {
  const paint: Paint = (v) => {
    const dirs = under(v.folders, folder.id);
    return { ...v, folders: v.folders.map((d) => (dirs.has(d.id) ? { ...d, ...shown(to) } : d)), files: v.files.map((f) => (dirs.has(f.folder) ? { ...f, ...shown(to) } : f)) };
  };
  return act(owner, paint, () => api<Done>("POST", "/locker/level", { folders: [folder.id], ...to, owner }));
}
export const moveTo = (owner: string, files: readonly LockerFile[], to: string): Promise<void> =>
  batches(files, (part) => act(owner, (v) => change(v, setOf(part), { folder: to }), () => api<Done>("POST", "/locker/move", { files: ids(part), to, owner }), ids(part), { folder: to }));
/** 進回收桶，30 天內可以拿回來，所以不問「確定嗎」。 */
export const remove = (owner: string, files: readonly LockerFile[]): Promise<void> => batches(files, (part) => act(owner, (v) => takeOut(v, setOf(part)), () => api<Done>("POST", "/locker/delete", { files: ids(part), owner })));
export const rename = (owner: string, file: LockerFile, name: string): Promise<unknown> =>
  act(owner, (v) => change(v, new Set([file.id]), { name }), () => api<Done>("PUT", `/locker/files/${file.id}`, { name }), [file.id], { name });

export const editFolder = (owner: string, folder: LockerFolder, to: { name?: string; slug?: string; parent?: string }): Promise<unknown> =>
  act(owner, (v) => recount({ ...v, folders: v.folders.map((d) => (d.id === folder.id ? { ...d, ...to } : d)) }), () => api<Done>("PUT", `/locker/folders/${folder.id}`, { ...to, owner }));
/** 刪資料夾：裡面的檔案和下一層往上搬一層，不會跟著刪。 */
export const dropFolder = (owner: string, folder: LockerFolder): Promise<unknown> => act(owner, (v) => dropDir(v, folder.id), () => api<Done>("DELETE", `/locker/folders/${folder.id}`));
export async function addFolder(owner: string, name: string, parent: string): Promise<LockerFolder | null> {
  try {
    const { folder } = await api<{ folder: LockerFolder }>("POST", "/locker/folders", { name, parent, owner });
    void act(owner, (v) => ({ ...v, folders: [...v.folders.filter((d) => d.id !== folder.id), folder] }), () => Promise.resolve({}));
    return folder;
  } catch (e) {
    flashText(errorText(e), "bad");
    return null;
  }
}

/** 新的檔案放進畫面。 */
export const putFiles = (owner: string, items: readonly LockerFile[]): Promise<unknown> => act(owner, (v) => putIn(v, items), () => Promise.resolve({}));
type Added = { items: LockerFile[]; had: { id: string; name: string }[] };
/** 選好的檔案在背後傳：可以繼續逛，每一頁上面都看得到進度。to 沒給＝照預設（創辦人一律白金以上，伺服器決定）。 */
export async function addFiles(owner: string, picked: readonly Picked[], folder: string, to: LevelChoice | null): Promise<void> {
  const had: string[] = [];
  let ok = 0;
  const bad: string[] = [];
  let level = "";
  await Promise.all(
    picked.map(async (p) => {
      try {
        const done = await uploadLater(p, (file) => api<Added>("POST", "/locker/files", { items: [{ hash: file.hash, name: p.name }], folder, owner, ...to }));
        had.push(...done.had.map((x) => x.name));
        ok += done.items.length;
        await putFiles(owner, done.items);
        for (const f of done.items) {
          level = levelWord(f).title;
          // 影片的縮圖：手機裡就有原檔，當場擷取一格最快，不用等伺服器。
          if (f.kind === "video" && !f.thumb) void sendFrame(owner, f, p.file);
        }
      } catch (e) {
        if (!(e instanceof RequestError && e.cancelled)) bad.push(`「${p.name}」${errorText(e)}`);
      } finally {
        p.forget();
      }
    }),
  );
  const say = [ok ? `已存好 ${ok} 個${level ? `（${level}）` : ""}` : "", had.length ? `${had.length > 1 ? `${had.length} 個` : `「${had[0]}」`}以前就存過了，沒有重複存` : "", ...bad.slice(0, 2)].filter(Boolean);
  if (say.length) flashText(say.join("；"), bad.length ? "bad" : had.length && !ok ? "plain" : "good");
}
async function sendFrame(owner: string, f: LockerFile, file: Blob): Promise<void> {
  const pic = await frameOf(file).catch(() => null);
  if (!pic) return;
  const done = await api<{ thumb: string | null }>("PUT", `/locker/files/${f.id}/thumb`, pic).catch(() => null);
  if (done?.thumb) void putFiles(owner, [{ ...f, thumb: done.thumb }]);
}
export async function addLink(owner: string, url: string, name: string, folder: string, to: LevelChoice | null): Promise<boolean> {
  try {
    const done = await api<Added>("POST", "/locker/links", { url, ...(name ? { name } : {}), folder, owner, ...to });
    await putFiles(owner, done.items);
    flashText(done.items.length ? "已存好" : `這個連結以前就存過了（「${done.had[0]?.name ?? ""}」）`, done.items.length ? "good" : "plain");
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
/** 新檔案預設誰看得到（null＝不設：LINE 傳來的是公開，自己上傳的每次都問）。 */
export async function setDefault(use: "line" | "upload", to: LevelChoice | null): Promise<void> {
  try {
    const { defaults } = await api<Pick<LockerView["locker"], "defaults">>("PUT", "/locker/settings", { new: { [use]: to } });
    await mutate<LockerMine>(MINE, (d) => (d.view ? { ...d, view: { ...d.view, locker: { ...d.view.locker, defaults } } } : d), () => Promise.resolve());
  } catch (e) {
    flashText(errorText(e), "bad");
  }
}

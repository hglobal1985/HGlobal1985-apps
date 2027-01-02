/** 檔案庫的動作：打開、下載、放檔案進來、整理。按了就生效，能復原的最下面會有「復原」。 */
import { api, errorText, refresh, RequestError } from "@kit/data";
import { go, openOutside } from "@kit/layers";
import { askLogin, confirmAsk, flashFail, flashText, type Picked, undoBar, type UndoInfo } from "@kit/ui";
import { DEPOT, type DepotAbout, type DepotAdded, type DepotFile, type DepotTag } from "@shared/depot.ts";
import type { DownloadWho } from "@shared/gate-download.ts";
import type { LevelChoice } from "@shared/locker.ts";
import { saveUrl } from "../files/save";
import { maySave } from "../files/save-gate.tsx";
import { uploadLater } from "../files/uploads.ts";
import { type FileUrl, viewFile } from "../files/view.ts";
import { explainShut } from "../share/explain.ts";
import { goOf, hintsOf, ownOnly } from "./core.ts";

/** 改了東西以後要重新拿的：檔案庫、後台那一頁、檔案頁。 */
export const again = (): Promise<unknown> => refresh("/depot", "/admin/depot", "/locker/files/");
type Done = { undo?: UndoInfo | null };
export async function act<T extends Done>(method: "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T | null> {
  try {
    const done = await api<T>(method, path, body);
    if (done.undo) undoBar(done.undo, () => void again());
    void again();
    return done;
  } catch (e) {
    flashFail(e);
    return null;
  }
}
const ids = (files: readonly DepotFile[]): string[] => files.map((f) => f.id);

const ask = (f: DepotFile, play?: boolean) => (): Promise<FileUrl> => api<FileUrl>("POST", `/depot/files/${f.id}/open`, play ? { play } : {});
/** 打不開的：還沒登入就請他登入，其他的說原因。可以打開回 false。 */
export function shut(f: DepotFile): boolean {
  if (!f.lock) return false;
  if (f.lock.why === "login") void askLogin("登入後就能打開檔案", "課程的檔案登入以後就可以看和下載。");
  else if (f.lock.why === "level" || !explainShut({ why: f.lock.why, text: f.lock.text })) flashText(f.lock.text);
  return true;
}
export function openFile(f: DepotFile): void {
  if (shut(f)) return;
  const to = goOf(f);
  if (to) return go(to);
  // 課程清單裡的雲端文件：直接打開原本的網址，順便記一次點閱。
  if (f.link) return openOutside(f.link), void ask(f, true)().catch(() => undefined);
  viewFile({ name: f.name, type: f.kind, size: f.size, ask: ask(f, true), save: ask(f), gate: f.save });
}
export async function saveFile(f: DepotFile): Promise<void> {
  if (shut(f) || !(await maySave(f.save, () => openFile(f)))) return;
  try {
    await saveUrl(await ask(f)());
  } catch (e) {
    flashFail(e);
  }
}

// ───────────── 放進來 ─────────────
export type Place = { folder: string; to: LevelChoice | null; tags: number[]; note: string };
const body = (p: Place, tags: readonly number[]) => ({ folder: p.folder, tags, ...(p.note ? { note: p.note } : {}), ...p.to });
const hadText = (had: DepotAdded["had"]): string => (had.length > 1 ? `${had.length} 個以前就有了，標籤已經補上` : had.length ? `「${had[0]!.name}」以前就有了（${had[0]!.where}），標籤已經補上` : "");
/** 選好的檔案在背後傳，可以繼續逛；檔名裡寫到品牌的自動貼上那個品牌。 */
export async function addFiles(picked: readonly Picked[], at: Place, tags: readonly DepotTag[]): Promise<void> {
  const had: DepotAdded["had"] = [];
  const bad: string[] = [];
  let ok = 0;
  await Promise.all(
    picked.map(async (p) => {
      try {
        const own = [...new Set([...at.tags, ...(picked.length > 1 ? hintsOf([p.name], tags) : [])])];
        const done = await uploadLater(p, (file) => api<DepotAdded>("POST", "/depot/files", { items: [{ hash: file.hash, name: p.name }], ...body(at, own) }));
        ok += done.items.length;
        had.push(...done.had);
      } catch (e) {
        if (!(e instanceof RequestError && e.cancelled)) bad.push(`「${p.name}」${errorText(e)}`);
      } finally {
        p.forget();
      }
    }),
  );
  void again();
  const say = [ok ? `已放好 ${ok} 個檔案` : "", hadText(had), ...bad.slice(0, 2)].filter(Boolean);
  if (say.length) flashText(say.join("；"), bad.length ? "bad" : ok ? "good" : "plain");
}
export async function addLink(url: string, name: string, at: Place): Promise<boolean> {
  const done = await act<DepotAdded & Done>("POST", "/depot/links", { url, ...(name ? { name } : {}), ...body(at, at.tags) });
  if (done) flashText(hadText(done.had) || "已放好", done.had.length ? "plain" : "good");
  return !!done;
}

// ───────────── 整理 ─────────────
const skipped = (n: number): void => void (n && flashText(`課程裡的 ${n} 個沒有動，要到那一堂改`));
export async function setLevel(files: readonly DepotFile[], to: LevelChoice): Promise<void> {
  const { own, skip } = ownOnly(files);
  if (await act("POST", "/locker/level", { files: ids(own), ...to, owner: DEPOT })) skipped(skip);
}
export async function setSaveWho(files: readonly DepotFile[], who: DownloadWho): Promise<void> {
  const { own, skip } = ownOnly(files);
  if (await act("POST", "/depot/save", { files: ids(own), who })) skipped(skip);
}
export const setTags = (files: readonly DepotFile[], d: { add: number[]; drop: number[] }): Promise<unknown> => act("POST", "/depot/tags", { files: ids(files), ...d });
export const moveFiles = (files: readonly DepotFile[], to: string): Promise<unknown> => act("POST", "/depot/move", { files: ids(files), to });
export const rename = (f: DepotFile, name: string): Promise<unknown> => act("PUT", `/locker/files/${f.id}`, { name });
export const setCaption = (f: DepotFile, caption: string): Promise<unknown> => act("PUT", `/locker/files/${f.id}`, { caption });
export const setNote = (f: DepotFile, note: string): Promise<unknown> => act("PUT", `/depot/files/${f.id}`, { note });
/** 進回收桶、30 天可以拿回來。還有地方在用的先寫清楚是哪裡；沒有就直接刪，不問。 */
export async function dropFiles(files: readonly DepotFile[]): Promise<boolean> {
  const { own, skip } = ownOnly(files);
  const uses = (await Promise.all(own.slice(0, 20).map((f) => api<DepotAbout>("GET", `/depot/files/${f.id}`).catch(() => null)))).flatMap((a) => a?.uses ?? []);
  if (uses.length) {
    const say = [...new Set(uses.map((u) => `《${u.course}》${u.title}`))];
    if (!(await confirmAsk("還有課程在用", `${say.slice(0, 6).join("\n")}${say.length > 6 ? `\n…還有 ${say.length - 6} 個地方` : ""}\n刪掉以後，那裡會打不開。`, "還是刪除"))) return false;
  }
  const done = await act("POST", "/locker/delete", { files: ids(own), owner: DEPOT });
  if (done) skipped(skip);
  return !!done;
}

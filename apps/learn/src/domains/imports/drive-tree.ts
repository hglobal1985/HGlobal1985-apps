/**
 * 讀一個 Google 雲端資料夾：不論裡面有幾層都讀完，每個檔案記得自己在哪一個資料夾（杜杜龍 2026-12-27）。
 * 讀不到的資料夾一定要說出來，不可以悄悄略過：剛開共用時，Google 會先開最外層、過一會兒才開到裡面，那時候讀就會少掉。
 */
import { type FoundDir, TOP_DIR } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { fail } from "../../kernel/http.ts";
import { net } from "../../kernel/net.ts";
import { type DriveMeta, askDrive, driveKey, FOLDER, SHORTCUT } from "../media/drive.ts";

/** short＝原本是捷徑：捷徑自己的編號（以前用它記過「加過了」）。at＝從外到內經過的資料夾。 */
export type DriveFile = DriveMeta & { short?: string; at: string[] };
export type DriveTree = { name: string; files: DriveFile[]; /** 只有一層就是空的。 */ dirs: FoundDir[]; note: string };
/** 一次最多列幾個檔案、讀幾個資料夾、同時讀幾個。 */
const [FILES, DIRS, AT_ONCE] = [1000, 400, 8];
/** 測試時不用真的等。 */
export const pause = { ms: (n: number): Promise<void> => new Promise((ok) => setTimeout(ok, n)) };

const why = (n: number): never =>
  n === 404 ? fail(404, "list_gone", "找不到這個資料夾，請確認連結，並把共用設成「知道連結的任何人可檢視」") : n === 400 || n === 403 ? fail(502, "source_down", "Google 不給讀：請把資料夾的共用設成「知道連結的任何人可檢視」") : fail(502, "source_down", "Google 雲端硬碟現在連不上，請稍後再試");
/** 問 Google；太忙就等一下再問，最多三次。inner＝裡面的資料夾，沒有開放回 null（其他的照讀）；Google 自己有問題就整個停下來，不可以只讀到一半。 */
async function ask<T>(key: string, path: string, inner = false): Promise<T | null> {
  for (let n = 0; ; n++) {
    const r = await net.fetch(`https://www.googleapis.com/drive/v3/files${path}&supportsAllDrives=true&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (r?.ok) return (await r.json()) as T;
    const busy = !r || r.status === 429 || r.status >= 500 || (r.status === 403 && /rate|quota/i.test(await r.text().catch(() => "")));
    if (!busy) return inner ? null : why(r.status);
    if (n >= 2) return why(r && r.status !== 403 ? r.status : 0);
    await pause.ms(500 * 3 ** n);
  }
}
const FIELDS = "nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,webViewLink,size,shortcutDetails(targetId,targetMimeType))";
/** 一個資料夾裡的全部（照名稱排，資料夾和檔案混在一起）；沒有開放回 null。 */
async function inside(key: string, id: string, inner: boolean): Promise<DriveMeta[] | null> {
  const out: DriveMeta[] = [];
  let token = "";
  do {
    const q = new URLSearchParams({ q: `'${id}' in parents and trashed = false`, fields: FIELDS, pageSize: "200", orderBy: "name_natural", includeItemsFromAllDrives: "true", ...(token ? { pageToken: token } : {}) });
    const got = await ask<{ files?: DriveMeta[]; nextPageToken?: string }>(key, `?${q}`, inner);
    if (!got) return null;
    out.push(...(got.files ?? []));
    token = got.nextPageToken ?? "";
  } while (token && out.length < FILES);
  return out;
}

/** list：null＝沒有開放；沒有這一項＝太多了，還沒讀到這裡。 */
type Node = { id: string; name: string; path: string[]; list?: DriveMeta[] | null; kids: Node[] };
const realId = (f: DriveMeta): { id: string; folder: boolean } => (f.mimeType === SHORTCUT ? { id: f.shortcutDetails?.targetId ?? f.id, folder: f.shortcutDetails?.targetMimeType === FOLDER } : { id: f.id, folder: f.mimeType === FOLDER });

export async function driveTree(b: Base, ref: string): Promise<DriveTree> {
  const key = driveKey(b) || fail(503, "no_key", "還沒有設定 Google 雲端硬碟的金鑰，讀不到資料夾");
  const top: Node = { id: ref, name: "", path: [], kids: [] };
  // 捷徑可能指回上一層：同一個資料夾只讀一次。
  const seen = new Set([ref]);
  let [files, dirs, more] = [0, 0, false];
  /** 讀這幾個，回它們裡面的資料夾（還沒讀）。 */
  const read = async (nodes: readonly Node[]): Promise<Node[]> => {
    const next: Node[] = [];
    for (let i = 0; i < nodes.length; i += AT_ONCE) {
      const part = nodes.slice(i, i + AT_ONCE);
      const got = await Promise.all(part.map((n) => (files >= FILES ? undefined : inside(key, n.id, n !== top))));
      part.forEach((n, k) => {
        n.list = got[k];
        if (n.list === undefined) more = true;
        for (const f of n.list ?? []) {
          const { id, folder } = realId(f);
          if (!folder) files++;
          else if (seen.has(id)) continue;
          else if (dirs >= DIRS) more = true;
          else {
            dirs++;
            seen.add(id);
            const kid: Node = { id, name: f.name, path: [...n.path, id], kids: [] };
            n.kids.push(kid);
            next.push(kid);
          }
        }
      });
    }
    return next;
  };
  const all: Node[] = [];
  const deep = async (from: Node[]): Promise<void> => {
    for (let level = from; level.length; level = await read(level)) if (level !== from || from[0] === top) all.push(...level);
  };
  const [head] = await Promise.all([ask<{ name?: string }>(key, `/${encodeURIComponent(ref)}?fields=name`), deep([top])]);
  // 讀不到的、空的：等一下再讀一次。剛開共用時，Google 要幾秒鐘才會開到裡面那幾層。
  const none = all.filter((n) => n !== top && n.list !== undefined && !n.list?.length);
  if (none.length) {
    await pause.ms(1500);
    await deep(none);
  }

  const out: DriveFile[] = [];
  const list: FoundDir[] = [];
  const nested = all.length > 1;
  const walk = (n: Node, up: string): void => {
    if (n.list === undefined) return;
    const own = (n.list ?? []).filter((f) => !realId(f).folder);
    if (n !== top) list.push({ id: n.id, name: n.name || "沒有名稱的資料夾", up, state: !n.list ? "shut" : n.list.length ? "ok" : "empty" });
    else if (nested && own.length) list.push({ id: TOP_DIR, name: "最外層的檔案", up: "", state: "ok" });
    out.push(...own.map((f) => ({ ...f, at: nested ? (n === top ? [TOP_DIR] : n.path) : [] })));
    for (const k of n.kids) walk(k, n === top ? "" : n.id);
  };
  walk(top, "");
  if (out.length > FILES) more = true;
  const shut = list.filter((d) => d.state === "shut");
  const note = [
    shut.length ? `有 ${shut.length} 個資料夾讀不到（共用沒有開放）：${shut.slice(0, 5).map((d) => `「${d.name}」`).join("")}${shut.length > 5 ? "…" : ""}` : "",
    more ? `這個資料夾很大，先列出前 ${Math.min(out.length, FILES)} 個檔案；其他的請貼裡面那個資料夾的網址` : "",
  ].filter(Boolean).join("。");
  return { name: head?.name ?? "", files: await realOnes(b, out.slice(0, FILES)), dirs: list, note };
}
/** 捷徑換成它指到的檔案（種類、大小、網址都要真的那一個）；同一個檔案又放捷徑又放本人的，只留本人。看不到的照捷徑說的種類，不寫大小。順序不變。 */
async function realOnes(b: Base, files: readonly DriveFile[]): Promise<DriveFile[]> {
  const own = new Set(files.flatMap((f) => (f.mimeType === SHORTCUT ? [] : [f.id])));
  const real = new Map<DriveFile, DriveFile>();
  const short = files.filter((f) => f.mimeType === SHORTCUT);
  for (let i = 0; i < short.length; i += 10)
    await Promise.all(short.slice(i, i + 10).map(async (f) => {
      const { targetId: id = f.id, targetMimeType: mimeType = "" } = f.shortcutDetails ?? {};
      const got = await askDrive(b, id).catch(() => null);
      real.set(f, got ? { ...got, name: f.name || got.name, short: f.id, at: f.at } : { id, name: f.name, mimeType, createdTime: f.createdTime, short: f.id, at: f.at });
    }));
  const out = new Map<string, DriveFile>();
  for (const f of files) {
    const x = real.get(f) ?? f;
    if (!out.has(x.id) && (x === f || !own.has(x.id))) out.set(x.id, x);
  }
  return [...out.values()];
}

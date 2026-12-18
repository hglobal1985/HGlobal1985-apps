/**
 * 儲存櫃「長按進入多選編輯」的純邏輯（杜杜龍 2026-12-18「長按縮圖就可以編輯」）：
 * 勾選／全選的計算、剪下貼上的暫存、整批送伺服器前的分批。畫面在 `locker-select-bar.tsx`，由 `locker-body.tsx` 接起來。
 * 這個檔案不引用任何畫面套件，才能直接用 node 跑測試（`tests/locker-select.test.ts`）。
 */

/** 伺服器一次最多收幾個檔案編號（`routes/locker-batch.ts` 的 `BATCH_MAX` 要一樣）。 */
export const BATCH_MAX = 200;
/** 一次最多分享幾個連結（太多對方也看不完，訊息也會被通訊軟體截斷）。 */
export const SHARE_MAX = 20;

/** 勾選或取消一個。 */
export function toggleId(sel: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(sel);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** 目前列出來的是不是全部都勾了（一個都沒有列＝不算）。 */
export const allPicked = (sel: ReadonlySet<string>, ids: readonly string[]): boolean => ids.length > 0 && ids.every((id) => sel.has(id));

/** 「全選」鈕：還沒全勾＝把列出來的全部勾起來（原本勾的留著）；已經全勾＝把列出來的全部取消。 */
export function pickAll(sel: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(sel);
  if (allPicked(sel, ids)) for (const id of ids) next.delete(id);
  else for (const id of ids) next.add(id);
  return next;
}

/** 清單重新讀取後：已經不存在（被刪掉、搬走看不到）的從勾選裡拿掉。沒有變動就回傳原本那一份。 */
export function keepKnown(sel: ReadonlySet<string>, known: (id: string) => boolean): ReadonlySet<string> {
  const next = new Set([...sel].filter(known));
  return next.size === sel.size ? sel : next;
}

/** 分批：一次最多 BATCH_MAX 個。 */
export function chunks<T>(list: readonly T[], size = BATCH_MAX): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** 勾選的檔案是不是都在同一個資料夾：是＝回傳那個資料夾編號（最上層是空字串）；不是＝null。 */
export function commonFolder(items: readonly { folderId: string }[]): string | null {
  if (!items.length) return null;
  const first = items[0]!.folderId;
  return items.every((x) => x.folderId === first) ? first : null;
}

/** 剪下的檔案：誰的儲存櫃、哪些檔案、原本各在哪個資料夾。 */
export type LockerClip = { owner: string; ids: string[]; folders: string[] };

let clip: LockerClip | null = null;
const listeners = new Set<() => void>();
export const getLockerClip = (): LockerClip | null => clip;
/** 記下／清掉剪下的檔案（只記在這次開網頁期間；重新整理頁面就沒有了，檔案本身不受影響）。 */
export function setLockerClip(next: LockerClip | null): void {
  clip = next && next.ids.length ? next : null;
  listeners.forEach((fn) => fn());
}
export function onLockerClip(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * 「貼到這裡」能不能按：
 * none＝沒有剪下的東西（或是別人儲存櫃剪的，這裡不顯示）；same＝剪下的檔案本來就全部在這個資料夾（按鈕變灰）；ok＝可以貼。
 */
export function pasteState(c: LockerClip | null, owner: string, folderId: string): "none" | "same" | "ok" {
  if (!c || c.owner !== owner || !c.ids.length) return "none";
  return c.folders.length > 0 && c.folders.every((f) => f === folderId) ? "same" : "ok";
}

/** 一次分享好幾個檔案的文字：每個檔案「名稱＋網址」，中間空一行。 */
export function shareLines(items: readonly { name: string; url: string }[]): string {
  return items.map((x) => `${x.name.replace(/\.txt$/i, "")}\n${x.url}`).join("\n\n");
}

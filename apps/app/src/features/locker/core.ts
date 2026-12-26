/** 雲端檔案的純計算：分類、排序、分組、資料夾、網址。不碰畫面、不問伺服器（測試看 tests/locker-core.test.ts）。 */
import { type LockerFile, type LockerFolder, type LockerView, type LockerWho, bytesText, isChatFolder, VIDEO_KINDS } from "@shared/locker.ts";
import { fileKind } from "@shared/links.ts";
import { addDays, clock, twDay } from "@shared/time.ts";

// ───────────── 分類 ─────────────
export type Tab = "all" | "photo" | "video" | "audio" | "link" | "doc";
export const TABS: readonly { key: Tab; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "photo", label: "照片" },
  { key: "video", label: "影片" },
  { key: "audio", label: "音檔" },
  { key: "link", label: "連結" },
  { key: "doc", label: "檔案" },
];
type Sorted = Pick<LockerFile, "kind" | "embed" | "link">;
export function tabOf(f: Sorted): Exclude<Tab, "all"> {
  if (f.kind === "image") return "photo";
  if (f.embed || VIDEO_KINDS.includes(f.kind)) return "video";
  if (f.kind === "audio") return "audio";
  return f.link === undefined ? "doc" : "link";
}
/** 有畫面可以看的排成縮圖格，其他的排成一列一列。 */
export const isTile = (f: Sorted): boolean => ["photo", "video"].includes(tabOf(f));
/** 全站的播放器放得出來、AI 聽得到聲音的。 */
export const isMedia = (f: Pick<LockerFile, "kind">): boolean => ["youtube", "video", "audio"].includes(f.kind);
/** 系統讀得出每一頁的字的文件。 */
export const isDoc = (f: Pick<LockerFile, "kind" | "link">): boolean => f.link === undefined && ["pdf", "word", "ppt", "excel", "text"].includes(f.kind);
export const ofTab = <T extends Sorted>(list: readonly T[], tab: Tab): T[] => (tab === "all" ? [...list] : list.filter((f) => tabOf(f) === tab));

// ───────────── 排序 ─────────────
export type SortBy = "at" | "day" | "name";
export type Sort = { by: SortBy; desc: boolean };
export const SORTS: readonly { key: SortBy; label: string; down: string; up: string }[] = [
  { key: "at", label: "上傳日期", down: "新到舊", up: "舊到新" },
  { key: "day", label: "檔案日期", down: "新到舊", up: "舊到新" },
  { key: "name", label: "檔名", down: "倒著排", up: "順著排" },
];
export const FIRST_SORT: Sort = { by: "at", desc: true };
/** 照檔名第一次按是順著排；日期是新的在前面。 */
export const flipSort = (now: Sort, by: SortBy): Sort => (now.by === by ? { by, desc: !now.desc } : { by, desc: by !== "name" });
const byName = new Intl.Collator("zh-Hant", { numeric: true }).compare;
/** 同一天的再照存進來的時間排。 */
export function sortFiles<T extends LockerFile>(list: readonly T[], { by, desc }: Sort): T[] {
  const turn = desc ? -1 : 1;
  const text = (a: string, z: string): number => (a < z ? -1 : a > z ? 1 : 0);
  return [...list].sort((a, z) => turn * ((by === "name" ? byName(a.name, z.name) : by === "day" ? text(a.day, z.day) : 0) || text(a.at, z.at)));
}

// ───────────── 縮圖一列幾張 ─────────────
/** 五段：一張一張看 → 大 → 一般 → 小（一個月一個月分）→ 最小（一年一年分）。 */
export const ZOOMS = 5;
export const ZOOM_START = 2;
export type GroupBy = "none" | "month" | "year";
export function zoomOf(step: number, width: number): { cols: number; group: GroupBy } {
  const base = width >= 1000 ? 8 : width >= 760 ? 6 : width >= 520 ? 4 : 3;
  const cols = [1, Math.max(2, Math.round((base * 2) / 3)), base, Math.round((base * 5) / 3), Math.round((base * 8) / 3)][step] ?? base;
  return { cols, group: step === 3 ? "month" : step === 4 ? "year" : "none" };
}
export const dayOf = (f: LockerFile, by: SortBy): string => (by === "day" ? f.day : twDay(Date.parse(f.at)));
/** 縮圖格一列一列的內容：分組的標題自己一列。 */
export type TileRow<T> = { key: string; title: string; n: number } | { key: string; files: T[] };
export function tileRows<T extends LockerFile>(files: readonly T[], cols: number, group: GroupBy, by: SortBy): TileRow<T>[] {
  const out: TileRow<T>[] = [];
  const groups: { title: string; files: T[] }[] = [];
  for (const f of files) {
    const day = group === "none" || by === "name" ? "" : dayOf(f, by);
    const title = !day ? "" : group === "year" ? `${day.slice(0, 4)} 年` : `${day.slice(0, 4)} 年 ${Number(day.slice(5, 7))} 月`;
    const last = groups.at(-1);
    if (last && last.title === title) last.files.push(f);
    else groups.push({ title, files: [f] });
  }
  for (const g of groups) {
    if (g.title) out.push({ key: `t:${g.title}`, title: g.title, n: g.files.length });
    for (let i = 0; i < g.files.length; i += cols) out.push({ key: g.files[i]!.id, files: g.files.slice(i, i + cols) });
  }
  return out;
}

// ───────────── 資料夾 ─────────────
export const kidsOf = (all: readonly LockerFolder[], parent: string): LockerFolder[] => all.filter((f) => f.parent === parent).sort((a, z) => byName(a.name, z.name));
/** 從最外層走到這個資料夾，每一層都列出來；最外層是空的。 */
export function wayTo(all: readonly LockerFolder[], id: string): LockerFolder[] {
  const out: LockerFolder[] = [];
  for (let f = all.find((x) => x.id === id); f && !out.includes(f); f = all.find((x) => x.id === f!.parent)) out.unshift(f);
  return out;
}
/** 這個資料夾和底下每一層。 */
export function under(all: readonly LockerFolder[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of all) if (out.has(f.parent) && !out.has(f.id)) (out.add(f.id), (grew = true));
  }
  return out;
}
/** 可以搬去哪裡：全部資料夾照樹狀排好，deep＝第幾層。 */
export function treeOf(all: readonly LockerFolder[], parent = "", deep = 0): { folder: LockerFolder; deep: number }[] {
  return kidsOf(all, parent).flatMap((folder) => [{ folder, deep }, ...treeOf(all.filter((x) => x.id !== folder.id), folder.id, deep + 1)]);
}
export const filesIn = (v: Pick<LockerView, "files">, folder: string): LockerFile[] => v.files.filter((f) => f.folder === folder);

// ───────────── 網址 ─────────────
/** 整櫃和裡面每個資料夾的網址：/TW1234567/LINE/資料夾/資料夾。 */
export function lockerPath(who: Pick<LockerWho, "id" | "code">, all: readonly LockerFolder[] = [], folder = ""): string {
  const tail = wayTo(all, folder).map((f) => `/${encodeURIComponent(f.slug)}`).join("");
  return who.code ? `/${who.code}/LINE${tail}` : `/locker/${encodeURIComponent(who.id)}${tail}`;
}
/** 分享出去的檔案網址：/TW1234567/2026-k7m（主人沒有會員編號時用檔案編號，也永遠不變）。 */
export const sharePath = (f: Pick<LockerFile, "id" | "code">, code: string | null | undefined): string => (code && f.code ? `/${code}/${f.code}` : filePath(f.id));
export const filePath = (id: string): string => `/f/${id}`;

// ───────────── 文字 ─────────────
export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
/** 顯示的日期：2026/12/26。 */
export const slashDay = (day: string): string => day.replaceAll("-", "/");
/** 一列檔案下面的小字：日期・多大（影音寫多長、連結寫網域）。 */
export function lineOf(f: LockerFile, by: SortBy): string {
  const size = f.link ? hostOf(f.link) : f.seconds ? clock(f.seconds) : f.bytes ? bytesText(f.bytes) : "";
  return [slashDay(dayOf(f, by)), size || fileKind(f.kind).label].filter(Boolean).join("・");
}
/** 存進哪個月的月份選單：這個月和前後幾個月。 */
export function monthsAround(today: string, back = 2, ahead = 4): string[] {
  const out: string[] = [];
  let at = `${today.slice(0, 7)}-01`;
  for (let i = 0; i < back; i++) at = `${addDays(at, -1).slice(0, 7)}-01`;
  for (let i = 0; i <= back + ahead; i++) {
    out.push(at.slice(0, 7));
    at = `${addDays(at, 32).slice(0, 7)}-01`;
  }
  return out;
}

// ───────────── 先改畫面（送出成功以前先看到結果）─────────────
/** 檔案或資料夾有變動以後，每個資料夾裡有幾個檔案重算一次。 */
export function recount(v: LockerView): LockerView {
  const n = new Map<string, number>();
  for (const f of v.files) for (const d of wayTo(v.folders, f.folder)) n.set(d.id, (n.get(d.id) ?? 0) + 1);
  return { ...v, folders: v.folders.map((d) => (d.n === (n.get(d.id) ?? 0) ? d : { ...d, n: n.get(d.id) ?? 0 })) };
}
/** 新的放進來；同一個編號的換成新的。 */
export function putIn(v: LockerView, items: readonly LockerFile[]): LockerView {
  const ids = new Set(items.map((x) => x.id));
  const old = v.files.filter((f) => !ids.has(f.id));
  return recount({ ...v, files: [...items, ...old], locker: { ...v.locker, bytes: [...items, ...old].reduce((s, f) => s + f.bytes, 0) } });
}
export function takeOut(v: LockerView, ids: ReadonlySet<string>): LockerView {
  const files = v.files.filter((f) => !ids.has(f.id));
  return recount({ ...v, files, locker: { ...v.locker, bytes: files.reduce((s, f) => s + f.bytes, 0) } });
}
export const change = (v: LockerView, ids: ReadonlySet<string>, to: Partial<LockerFile>): LockerView => recount({ ...v, files: v.files.map((f) => (ids.has(f.id) ? { ...f, ...to } : f)) });
/** 刪掉一個資料夾：裡面的檔案和下一層往上搬一層。 */
export function dropDir(v: LockerView, id: string): LockerView {
  const up = v.folders.find((d) => d.id === id)?.parent ?? "";
  return recount({ ...v, folders: v.folders.filter((d) => d.id !== id).map((d) => (d.parent === id ? { ...d, parent: up } : d)), files: v.files.map((f) => (f.folder === id ? { ...f, folder: up } : f)) });
}

// ───────────── 這一顆為什麼不能按 ─────────────
export type MenuFor = { file: LockerFile; edit: boolean; /** 可以下載的網址；不能下載是 null。 */ download: string | null; member: boolean; /** 創辦人的檔案權限固定。 */ fixed: boolean; desks: number };
/** 「⋯」選單裡這一項不能用的原因（灰色、按了說明）；可以用回 undefined。每一項永遠都在，位置不會變來變去。 */
export function menuWhy(key: string, { file: f, edit, download, member, fixed, desks }: MenuFor): string | undefined {
  const mine = "只有上傳者本人可以用";
  if (key === "list") return member ? undefined : "登入後才能加進清單";
  if (key === "transcript") return isMedia(f) || isDoc(f) ? undefined : f.kind === "ganjing" ? "乾淨世界的影片用它自己的字幕，沒有逐字稿" : "只有影片、聲音和文件才有逐字稿";
  if (key === "download") return download ? undefined : f.link !== undefined ? "連結沒有檔案可以下載" : "照片、影片、聲音只有上傳者本人可以下載";
  if (key === "level") return !edit ? mine : fixed ? "寰宇創辦人的檔案固定「寰宇白金以上」" : undefined;
  if (["rename", "move", "delete", "replace"].includes(key)) return edit ? undefined : mine;
  if (key === "edm" || key === "schedule") return f.kind !== "image" ? "只有照片可以上架" : desks ? undefined : "你目前沒有管理中心的權限";
  return undefined;
}
export { isChatFolder };

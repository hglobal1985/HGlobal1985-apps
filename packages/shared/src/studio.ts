/**
 * 編輯課程用的資料，伺服器和編輯畫面共用同一套（docs/new/notes/studio.md）。
 * 畫面上改的是一份 StudioDoc；按「發布」只送「改了什麼」（Edits：每一項原本是什麼、現在是什麼）。
 * 因為每一項都帶著「原本」，兩個人同時改可以直接合起來；只有改到同一項才需要問人。
 * 復原、看舊版本、恢復，都是把同一份 Edits 倒過來做。
 */
import { type CourseHead, HEAD_LABEL, VIEW_SCOPE_LABEL, type ViewScope } from "./gate.ts";
import { DOWNLOAD_LABEL, type DownloadWho } from "./gate-download.ts";
import { readNewSeries } from "./new-series.ts";
import { clock } from "./time.ts";

export type HostDoc = { unit: string | null; name: string };
/** 上台的人。id 空白＝還沒對到人（發布時用名字找，找不到就新增一位）；member＝從會員名冊挑的（只有剛挑的時候有）。 */
export type PersonDoc = { id: string; name: string; role: "speaker" | "host"; rank: string; title: string; face: boolean; member?: string };
/** 檔案或連結。main＝這筆教材本身；其他是另外附的。檔案也有 url 的＝從 Google 雲端搬進來的，記得原本在哪裡。 */
export type FileDoc = { id: string; main: boolean; name: string; kind: "file" | "link"; type: string; key: string | null; hash: string | null; url: string | null; size: number; mime: string; /** 這個檔案自己的：誰可以預覽、下載（沒有＝照這門課的）。 */ look?: DownloadWho; save?: DownloadWho };
export type EarlyDoc = { price: number; until: string };
export type RectDoc = { x: number; y: number; w: number };

export type CourseFields = {
  /** course 要報名的課程／list 直接看的教材清單。 */
  kind: "course" | "list";
  head: CourseHead;
  status: "draft" | "published" | "archived";
  title: string;
  about: string;
  cats: string[];
  brands: string[];
  /** 系列編號；空白＝沒有系列。 */
  series: string;
  seriesHidden: boolean;
  /** 繼承系列卡的設定（inherit.ts）：打勾＝照系列；下面的欄位還是存自己原本的，取消打勾就用回來。 */
  inherit: boolean;
  /** 每一筆標題下面要不要都寫「短片」「主題」。已經拿掉不給選（杜杜龍 2026-12-27）：新的一律 mixed，以前設好的照舊。 */
  listType: "mixed" | "shorts" | "theme";
  hosts: HostDoc[];
  guidance: string;
  scope: ViewScope;
  minRank: string;
  presidentOk: boolean;
  inviteOnly: boolean;
  /** 免費、但是一定要報名。 */
  enrollOn: boolean;
  /** 報名時可以輸入邀請碼（每一門課都可以自己打開）。 */
  codeOn: boolean;
  inviteCode: string;
  price: number;
  priceTba: boolean;
  early: EarlyDoc | null;
  diamondFree: boolean;
  payNote: string;
  starts: string | null;
  ends: string | null;
  location: string;
  noLocation: boolean;
  online: boolean;
  /** 裡面的檔案和文件連結也列在找課的「檔案下載」，放進同名的資料夾。 */
  inDepot: boolean;
  /** Google 雲端的原始檔案存一份進行動大學；關著＝維持連結。 */
  ownFiles: boolean;
  /** 附件給誰在網站上預覽（空白＝看得到課就可以）。 */
  look: DownloadWho;
  /** 附件給誰下載（空白＝照全站預設）。 */
  download: DownloadWho;
  /** 報名通過的人也可以下載附件。 */
  downloadEnrolled: boolean;
  chapterCovers: boolean;
  blockPhotos: boolean;
  showDates: boolean;
  sheetStrip: string;
  tint: string;
  /** 自己取的網址最後一段（系列底下）；空白＝自動。 */
  url: string;
  /** 直式海報（EDM）的封面：課程頁、活動海報先看到的那一張。 */
  edm: string | null;
  /** 橫式封面：找課、卡片、分享用的。 */
  cover: string | null;
  /** 其他的海報（直的、橫的都可以），接在封面後面一起輪播。 */
  posters: string[];
  rect: RectDoc | null;
  viewY: number;
};
/** 全部的海報，照輪播的順序：直式封面在最前面。 */
export const artKeys = (c: { edm: string | null; posters: readonly string[] }): string[] => [...new Set([...(c.edm ? [c.edm] : []), ...c.posters])];
/** 有海報就一定有直式封面：沒有指定的，第一張當封面；封面不會在其他海報裡再出現一次。 */
export function tidyArt<T extends { edm: string | null; posters: string[] }>(c: T): T {
  const [edm = null, ...posters] = artKeys(c);
  return same([edm, posters], [c.edm, c.posters]) ? c : { ...c, edm, posters };
}
export type BlockDoc = { id: string; title: string; inSheet: boolean; cats: string[]; brands: string[]; /** 內容來自別的清單的哪個區塊。 */ link: string | null; cover: string | null; poster: string | null };
/** 伺服器自己算的（畫面只能看）。刪掉的教材要能完整放回來，所以跟著教材一起留底。 */
export type LessonSys = { play: string; still: string | null; stillSrc: string | null; aiSec: number | null; made: string; short: boolean };
export type LessonDoc = {
  id: string;
  title: string;
  /** 影片或聲音：yt:編號、mux:編號、gj:編號、r2:鑰匙。 */
  media: string | null;
  start: number | null;
  end: number | null;
  minutes: number;
  on: string | null;
  fullMark: boolean;
  /** 只放在「附件」，課程頁的列表、縮圖和堂數都不算它（杜杜龍 2027-01-01）。 */
  asFile: boolean;
  isLead: boolean;
  isTopic: boolean;
  isSummary: boolean;
  /** null＝自動判斷；true、false＝人指定的。 */
  short: boolean | null;
  openNew: boolean | null;
  cover: string | null;
  thumbSec: number | null;
  people: PersonDoc[];
  files: FileDoc[];
  sys?: LessonSys;
};
/**
 * order 是整張卡從上到下的順序：「#區塊編號」後面跟著它的教材。最前面那些沒有區塊；「#full」後面的是整堂課的完整版影片（永遠在最後）。
 */
export type StudioDoc = { course: CourseFields; blocks: Record<string, BlockDoc>; lessons: Record<string, LessonDoc>; order: string[] };
export type Group = { block: string; lessons: string[] };
export const FULL = "full";

/** 一支影片的基本資料（顯示用）。 */
export type MediaInfo = { id: string; type: "youtube" | "mux" | "gj" | "audio" | "clip"; ref: string; seconds: number; ratio: number | null; title: string; poster: string | null; hls: string | null; dead: string | null };
/** GET /studio/courses/:id。 */
export type StudioCourse = {
  id: string;
  no: number;
  ver: number;
  path: string;
  doc: StudioDoc;
  media: Record<string, MediaInfo>;
  /** 連到 Google 雲端的檔案真正多大：雲端的檔案編號 → 大小；還沒問到的、線上文件不在裡面。 */
  sizes: Record<string, number>;
  /** 連結區塊帶進來的教材（只能看，要改去原本那張卡）。 */
  linked: Record<string, { course: { id: string; title: string; path: string }; title: string; lessons: { id: string; title: string }[] }>;
  /** 自己的區塊被哪幾張卡連過去用（刪區塊之前要讓編輯的人知道）。 */
  usedBy: Record<string, { id: string; title: string; path: string }[]>;
  can: StudioCan;
  /** 被系列固定住的欄位 → 為什麼。 */
  locked: Record<string, string>;
  /** 這張卡和別張不一樣的地方（畫面第一行的橘色橫幅）。 */
  special: string[];
  /** 已經報名的人數（改費用、日期前要讓編輯的人知道）。 */
  enrolled: number;
  made: { by: string; at: string } | null;
  edited: { by: string; at: string } | null;
};
/** all 總部；course 可以改課程資料；materials 可以動教材（幫手只有這個）；mine 自己上台分享的那幾筆；owner 只有杜杜龍能改的欄位。 */
/** manage＝看名單、指定幫手（總部和主辦中心的會長、主編、音控；小編沒有）。 */
export type StudioCan = { all: boolean; owner: boolean; manage: boolean; course: boolean; materials: boolean; remove: boolean; restore: boolean; mine: string[] };
/** 上台的人自己可以改自己那一筆的這幾項。 */
export const SPEAKER_FIELDS: ReadonlySet<string> = new Set(["title", "files", "cover", "thumbSec", "start", "end"]);

// ───────────── 改了什麼 ─────────────
/**
 * 路徑 → [原本, 現在]。c.欄位＝課程；b:編號.欄位、l:編號.欄位＝區塊、教材的某一項；b:編號、l:編號＝整個新增（原本 null）或刪除（現在 null）；order＝順序。
 */
export type Edits = Record<string, [was: unknown, now: unknown]>;
/** 兩個人改到同一項。gone＝我改的東西已經被對方刪掉。 */
export type Clash = { path: string; name: string; label: string; was: unknown; mine: unknown; theirs: unknown; gone: boolean; by: string; at: string };

/** 內容一不一樣（不管欄位順序；沒有和 null 算一樣）。 */
export function same(a: unknown, b: unknown): boolean {
  const x = a ?? null;
  const y = b ?? null;
  if (x === y) return true;
  if (typeof x !== "object" || typeof y !== "object" || !x || !y || Array.isArray(x) !== Array.isArray(y)) return false;
  if (Array.isArray(x)) return x.length === (y as unknown[]).length && x.every((v, i) => same(v, (y as unknown[])[i]));
  const p = x as Record<string, unknown>;
  const q = y as Record<string, unknown>;
  return [...new Set([...Object.keys(p), ...Object.keys(q)])].every((k) => same(p[k], q[k]));
}
const without = <T extends object>(x: T): Omit<T, "sys"> => {
  const { sys: _, ...rest } = x as T & { sys?: unknown };
  return rest as Omit<T, "sys">;
};
export function diff(a: StudioDoc, b: StudioDoc): Edits {
  const out: Edits = {};
  const put = (path: string, was: unknown, now: unknown) => void (same(was, now) || (out[path] = [was ?? null, now ?? null]));
  const fields = (p: object, q: object) => [...new Set([...Object.keys(p), ...Object.keys(q)])].filter((k) => k !== "id" && k !== "sys");
  for (const k of fields(a.course, b.course)) put(`c.${k}`, a.course[k as keyof CourseFields], b.course[k as keyof CourseFields]);
  for (const [t, x, y] of [["b", a.blocks, b.blocks], ["l", a.lessons, b.lessons]] as [string, Record<string, Record<string, unknown>>, Record<string, Record<string, unknown>>][])
    for (const id of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const p = x[id];
      const q = y[id];
      if (p === q) continue;
      if (p && q) for (const k of fields(p, q)) put(`${t}:${id}.${k}`, p[k], q[k]);
      else put(`${t}:${id}`, p, q);
    }
  put("order", a.order, b.order);
  return out;
}
/** 倒過來：拿來復原。 */
export const invert = (e: Edits): Edits => Object.fromEntries(Object.entries(e).map(([k, [was, now]]) => [k, [now, was]]));

export type Path = { on: "course" | "block" | "lesson" | "order"; id: string; field: string };
export function readPath(path: string): Path | null {
  if (path === "order") return { on: "order", id: "", field: "" };
  const m = /^(c|b|l)(?::([\w-]{1,64}))?(?:\.(\w{1,24}))?$/.exec(path);
  if (!m || (m[1] === "c" ? m[2] || !m[3] : !m[2])) return null;
  return { on: m[1] === "c" ? "course" : m[1] === "b" ? "block" : "lesson", id: m[2] ?? "", field: m[3] ?? "" };
}
const copy = (d: StudioDoc): StudioDoc => ({ course: { ...d.course }, blocks: { ...d.blocks }, lessons: { ...d.lessons }, order: d.order });
const shelf = (d: StudioDoc, p: Path): Record<string, { id: string }> => (p.on === "block" ? d.blocks : d.lessons);
function put(d: StudioDoc, p: Path, now: unknown): void {
  if (p.on === "order") d.order = now as string[];
  else if (p.on === "course") d.course = { ...d.course, [p.field]: now };
  else {
    const items = shelf(d, p);
    if (p.field) items[p.id] = { ...items[p.id]!, [p.field]: now };
    else if (now) items[p.id] = { ...(now as { id: string }), id: p.id };
    else delete items[p.id];
  }
}
/** 照著改（不檢查有沒有撞到別人），回新的一份。 */
export function apply(doc: StudioDoc, edits: Edits): StudioDoc {
  const d = copy(doc);
  for (const [path, [, now]] of Object.entries(edits)) {
    const p = readPath(path);
    if (p && (p.on === "course" || p.on === "order" || !p.field || shelf(d, p)[p.id])) put(d, p, now);
  }
  d.order = tidyOrder(d);
  return d;
}

// ───────────── 順序 ─────────────
/** 順序裡只留真的有的、不重複；漏掉的補在最上面；完整版影片在最後。 */
export function tidyOrder(d: StudioDoc): string[] {
  const seen = new Set<string>();
  const keep = (x: string) => !seen.has(x) && (x.startsWith("#") ? x === `#${FULL}` || !!d.blocks[x.slice(1)] : !!d.lessons[x]) && !!seen.add(x);
  const list = d.order.filter(keep);
  const at = list.indexOf(`#${FULL}`);
  const main = at < 0 ? list : list.slice(0, at);
  // 「#full」後面又接著別的區塊（兩個人同時改造成的）：那些區塊拉回前面。
  const tail = at < 0 ? [] : list.slice(at + 1);
  const cut = tail.findIndex((x) => x.startsWith("#"));
  const full = cut < 0 ? tail : tail.slice(0, cut);
  const back = cut < 0 ? [] : tail.slice(cut);
  const lost = Object.keys(d.lessons).filter((x) => !seen.has(x));
  const lostBlocks = Object.keys(d.blocks).filter((x) => !seen.has(`#${x}`)).map((x) => `#${x}`);
  return [...lost, ...main, ...back, ...lostBlocks, ...(full.length ? [`#${FULL}`, ...full] : [])];
}
/** 順序 → 一塊一塊：第一塊（block 空白）是沒有區塊的，最後可能有一塊 full。 */
export function groupsOf(order: readonly string[]): Group[] {
  const out: Group[] = [{ block: "", lessons: [] }];
  for (const x of order) if (x.startsWith("#")) out.push({ block: x.slice(1), lessons: [] });
  else out[out.length - 1]!.lessons.push(x);
  return out;
}
export const orderOf = (groups: readonly Group[]): string[] => groups.flatMap((g) => [...(g.block ? [`#${g.block}`] : []), ...g.lessons]);

/** 兩個人都動了同一份清單：各自新增、刪除的都算數；順序照「有重新排過」的那一邊（兩邊都排過就照我的）。 */
export function mergeIds(was: readonly string[], now: readonly string[], cur: readonly string[]): string[] {
  const [W, N, C] = [new Set(was), new Set(now), new Set(cur)];
  const moved = !same(was.filter((x) => N.has(x)), now.filter((x) => W.has(x)));
  const [base, other] = moved ? [now, cur] : [cur, now];
  const out = base.filter((x) => !(W.has(x) && !(moved ? C : N).has(x)));
  const has = new Set(out);
  other.forEach((x, i) => {
    if (has.has(x) || W.has(x)) return;
    // 放在它原本的上一個後面；上一個也不在了就再往上找。
    let at = -1;
    for (let j = i - 1; j >= 0 && at < 0; j--) at = out.indexOf(other[j]!);
    out.splice(at + 1, 0, x);
    has.add(x);
  });
  return out;
}

// ───────────── 合在一起 ─────────────
const keyOf = (x: unknown): string => (typeof x === "string" ? x : (x as { id?: string; name?: string }).id || (x as { unit?: string }).unit || (x as { name?: string }).name || JSON.stringify(x));
/** 清單型的欄位（分類、品牌、附件、上台的人、主辦）：各改各的一筆就合得起來；改到同一筆回 null。 */
function mergeList(was: unknown[], now: unknown[], cur: unknown[]): unknown[] | null {
  const by = (l: unknown[]) => new Map(l.map((x) => [keyOf(x), x]));
  const [W, N, C] = [by(was), by(now), by(cur)];
  const out: unknown[] = [];
  for (const k of mergeIds([...W.keys()], [...N.keys()], [...C.keys()])) {
    const [w, n, c] = [W.get(k), N.get(k), C.get(k)];
    if (!n || !c) out.push(n ?? c);
    else if (same(n, c) || same(w, n)) out.push(c);
    else if (same(w, c)) out.push(n);
    else return null;
  }
  return out;
}
/**
 * 把我的修改合進現在的樣子（cur 可能已經被別人改過）。keep＝撞到時指定「用我的」的項目。
 * clashes 有東西時 doc 只合了沒有撞到的，不可以拿去存。
 */
export function merge(cur: StudioDoc, edits: Edits, keep: ReadonlySet<string> = new Set()): { doc: StudioDoc; clashes: Omit<Clash, "by" | "at">[] } {
  const d = copy(cur);
  const clashes: Omit<Clash, "by" | "at">[] = [];
  for (const [path, [was, now]] of Object.entries(edits)) {
    const p = readPath(path);
    if (!p) continue;
    const hit = (theirs: unknown, gone = false) => void clashes.push({ path, name: nameOf(cur, p, was), label: labelOf(p), was, mine: now, theirs, gone });
    if (p.on === "order") {
      d.order = mergeIds(was as string[], now as string[], cur.order);
      continue;
    }
    const item = p.on === "course" ? (cur.course as unknown as Record<string, unknown>) : (shelf(cur, p)[p.id] as Record<string, unknown> | undefined);
    if (p.on !== "course" && !p.field) {
      if (now) item || put(d, p, now); // 已經有了＝剛才其實發布成功、只是回應斷線，不用再加一次
      else if (item && (keep.has(path) || same(without(item), without((was ?? {}) as object)))) put(d, p, null);
      else if (item) hit(without(item));
      continue;
    }
    if (!item) {
      if (!keep.has(path)) hit(null, true);
      continue;
    }
    const theirs = item[p.field] ?? null;
    if (same(theirs, now)) continue;
    if (same(theirs, was) || keep.has(path)) put(d, p, now);
    else {
      const both = Array.isArray(theirs) && Array.isArray(now) ? mergeList((was as unknown[]) ?? [], now, theirs) : null;
      if (both) put(d, p, both);
      else hit(theirs);
    }
  }
  d.order = tidyOrder(d);
  return { doc: d, clashes };
}

// ───────────── 給人看的字 ─────────────
export const COURSE_LABEL: Record<keyof CourseFields, string> = {
  kind: "類型", head: "專區", status: "上架狀態", title: "名稱", about: "說明", cats: "分類", brands: "品牌", series: "系列", seriesHidden: "在系列頁隱藏", inherit: "繼承系列卡的設定", listType: "每一筆的小標籤", hosts: "主辦單位", guidance: "指導單位",
  scope: "誰看得到", minRank: "獎銜限制", presidentOk: "會長不受獎銜限制", inviteOnly: "指定邀請", enrollOn: "一定要報名", codeOn: "開放邀請碼", inviteCode: "邀請碼", price: "費用", priceTba: "費用待定", early: "早鳥價", diamondFree: "鑽石免費", payNote: "繳費說明",
  starts: "開始日期", ends: "結束日期", location: "地點", noLocation: "不顯示地點", online: "線上", chapterCovers: "教材顯示封面", blockPhotos: "區塊可以放照片", showDates: "教材顯示日期", sheetStrip: "標題要去掉的字", tint: "文字封面的顏色",
  url: "網址", inDepot: `也放進${HEAD_LABEL.files}`, ownFiles: "把原始檔案搬進來", look: "誰可以打開附件", download: "誰可以下載附件", downloadEnrolled: "報名通過也可以下載", edm: "直式封面", cover: "橫式封面", posters: "海報", rect: "封面位置", viewY: "封面位置",
};
export const BLOCK_LABEL: Record<Exclude<keyof BlockDoc, "id">, string> = { title: "區塊名稱", inSheet: "出現在系列清單", cats: "分類", brands: "品牌", link: "連到別的清單", cover: "區塊封面", poster: "區塊海報" };
export const LESSON_LABEL: Record<Exclude<keyof LessonDoc, "id" | "sys">, string> = {
  title: "標題", media: "影片", start: "開始時間", end: "結束時間", minutes: "長度", on: "日期", fullMark: "標示完整版", asFile: "放在附件", isLead: "主講", isTopic: "主題", isSummary: "總結", short: "短片", openNew: "打開方式", cover: "封面", thumbSec: "封面秒數", people: "分享人", files: "檔案和連結",
};
const labelOf = (p: Path): string => (p.on === "order" ? "順序" : p.on === "course" ? (COURSE_LABEL as Record<string, string>)[p.field] : p.on === "block" ? (p.field ? (BLOCK_LABEL as Record<string, string>)[p.field] : "整個區塊") : p.field ? (LESSON_LABEL as Record<string, string>)[p.field] : "整筆教材") ?? p.field;
const oneLine = (s: unknown): string => String(s ?? "").replace(/\s+/g, " ").trim();
const cutText = (s: string, n = 24): string => (s.length > n ? `${s.slice(0, n)}…` : s);
function nameOf(d: StudioDoc, p: Path, was?: unknown): string {
  if (p.on === "course" || p.on === "order") return oneLine(d.course.title);
  const x = (shelf(d, p)[p.id] ?? was) as { title?: string } | undefined;
  return cutText(oneLine(x?.title)) || (p.on === "block" ? "沒有名稱的區塊" : "沒有標題的教材");
}
/** 一個值寫成人看得懂的字；圖片、檔案這種寫不出來的回 null。 */
function valueText(field: string, v: unknown): string | null {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "（空白）";
  if (typeof v === "boolean") return v ? "開" : "關";
  if (field === "start" || field === "end" || field === "thumbSec") return clock(Number(v));
  if (["title", "location", "guidance", "starts", "ends", "on", "price", "minutes", "url", "sheetStrip", "inviteCode"].includes(field)) return cutText(oneLine(v));
  if (field === "series") return readNewSeries(String(v))?.name ?? null;
  if (field === "status") return { published: "上架", draft: "下架", archived: "封存" }[v as CourseFields["status"]] ?? null;
  if (field === "download") return String(v).startsWith("rank:") ? null : DOWNLOAD_LABEL[v as keyof typeof DOWNLOAD_LABEL];
  if (field === "scope") return VIEW_SCOPE_LABEL[v as ViewScope] ?? null;
  if (["cats", "hosts", "people", "files"].includes(field)) return cutText((v as (string | { name: string })[]).map((x) => (typeof x === "string" ? x : x.name)).join("、"), 40);
  if (field === "about" || field === "payNote") return cutText(oneLine(v), 60);
  return null;
}
/** 兩個人改到同一項時，把三份內容寫給人看；圖片這種寫不出來的只說有沒有。 */
export const sayValue = (path: string, v: unknown): string => {
  const p = readPath(path);
  return !p || p.on === "order" ? "" : ((p.field ? valueText(p.field, v) : v ? "留著" : "刪除") ?? "（換成別的）");
};
/** 這次改了什麼，一行一件（舊版本清單、操作紀錄用）。doc＝改之前的樣子，用來寫名稱。 */
export function describe(edits: Edits, doc: StudioDoc): string[] {
  const out: string[] = [];
  const added = { block: [] as string[], lesson: [] as string[] };
  const removed = { block: [] as string[], lesson: [] as string[] };
  const items = new Map<string, string[]>();
  for (const [path, [was, now]] of Object.entries(edits)) {
    const p = readPath(path);
    if (!p) continue;
    if (p.on === "order") continue;
    if (p.on !== "course" && !p.field) {
      const list = now ? added[p.on] : removed[p.on];
      list.push(cutText(oneLine(((now ?? was) as { title?: string }).title)) || "沒有名稱");
      continue;
    }
    const [a, b] = [valueText(p.field, was), valueText(p.field, now)];
    const text = a !== null && b !== null ? `${labelOf(p)}：${a} → ${b}` : `改了${labelOf(p)}`;
    if (p.on === "course") out.push(text);
    else {
      const k = `${p.on[0]}:${p.id}`;
      items.set(k, [...(items.get(k) ?? []), text]);
    }
  }
  const listed = (l: string[]) => `${l.slice(0, 3).map((x) => `「${x}」`).join("、")}${l.length > 3 ? `等 ${l.length} 筆` : ""}`;
  if (added.block.length) out.push(`新增區塊${listed(added.block)}`);
  if (added.lesson.length) out.push(`新增教材${listed(added.lesson)}`);
  if (removed.block.length) out.push(`刪除區塊${listed(removed.block)}`);
  if (removed.lesson.length) out.push(`刪除教材${listed(removed.lesson)}`);
  for (const [k, texts] of items) {
    const p = readPath(k)!;
    out.push(`「${nameOf(doc, p)}」${texts.join("；")}`);
  }
  // 只有新增、刪除造成的順序變動不用特別寫。
  if (edits.order && !added.block.length && !added.lesson.length && !removed.block.length && !removed.lesson.length) out.push("調整順序");
  return out;
}

// ───────────── 檢查 ─────────────
export type Problem = { path: string; text: string };
export const LIMITS = { title: 120, about: 5000, cat: 20, cats: 30, brands: 30, location: 100, strip: 100, payNote: 500, posters: 30, inviteCode: 40, extras: 20, person: 60, personTitle: 50, people: 20, seconds: 86_400 } as const;
export const SUMMARY_TITLE = "總結";
const isDay = (s: string): boolean => {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; // 2 月 30 日這種也擋
};
/** 網址最後一段可以怎麼取；這幾個字網站自己要用。 */
export const URL_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
export const URL_KEPT: ReadonlySet<string> = new Set(["edit", "share", "api", "new", "admin", "series", "course", "courses"]);
/** 發布之前的檢查。前台先跑一次把字寫在欄位下面，伺服器再跑一次。 */
export function checkDoc(d: StudioDoc): Problem[] {
  const out: Problem[] = [];
  const no = (path: string, bad: unknown, text: string) => void (bad && out.push({ path, text }));
  const c = d.course;
  no("c.title", !c.title.trim(), "請輸入名稱");
  no("c.title", c.title.length > LIMITS.title, `名稱最多 ${LIMITS.title} 個字`);
  no("c.about", c.about.length > LIMITS.about, `說明最多 ${LIMITS.about} 個字`);
  no("c.cats", c.cats.length > LIMITS.cats || c.cats.some((x) => x.length > LIMITS.cat), `分類最多 ${LIMITS.cats} 個，每個最多 ${LIMITS.cat} 個字`);
  no("c.brands", c.brands.length > LIMITS.brands, `品牌最多選 ${LIMITS.brands} 個`);
  no("c.location", c.location.length > LIMITS.location, `地點最多 ${LIMITS.location} 個字`);
  no("c.price", !Number.isInteger(c.price) || c.price < 0 || c.price > 10_000_000, "費用請填 0 到 1000 萬的整數");
  no("c.payNote", c.payNote.length > LIMITS.payNote, `繳費說明最多 ${LIMITS.payNote} 個字`);
  no("c.inviteCode", c.codeOn && !c.inviteCode.trim(), "打開了邀請碼，請填一組");
  no("c.inviteCode", c.inviteCode.length > LIMITS.inviteCode, `邀請碼最多 ${LIMITS.inviteCode} 個字`);
  if (c.early) {
    no("c.early", !Number.isInteger(c.early.price) || c.early.price < 1 || c.early.price >= c.price, "早鳥價要比原價低");
    no("c.early", !isDay(c.early.until), "請選早鳥價到哪一天為止");
  }
  no("c.starts", c.starts && !isDay(c.starts), "開始日期不正確");
  no("c.ends", c.ends && !isDay(c.ends), "結束日期不正確");
  no("c.ends", c.ends && !c.starts, "請先選開始日期");
  no("c.ends", c.ends && c.starts && c.ends < c.starts, "結束日期不可以早於開始日期");
  no("c.url", c.url && (!URL_RE.test(c.url) || URL_KEPT.has(c.url)), "網址只能用小寫英文、數字和「-」，最多 60 個字");
  no("c.posters", c.posters.length > LIMITS.posters, `海報最多 ${LIMITS.posters} 張`);
  no("c.rect", c.rect && ![c.rect.x, c.rect.y, c.rect.w].every((n) => n >= 0 && n <= 1), "封面位置不正確，請重新調整");
  for (const b of Object.values(d.blocks)) no(`b:${b.id}.title`, b.title.length > LIMITS.title, `區塊名稱最多 ${LIMITS.title} 個字`);
  for (const g of groupsOf(d.order)) no(`b:${g.block}.link`, d.blocks[g.block]?.link && g.lessons.length, "連到別張卡的區塊不能再放自己的教材，請先把教材移到別的區塊");
  for (const l of Object.values(d.lessons)) {
    const at = `l:${l.id}`;
    no(`${at}.title`, !l.title.trim() && !l.isSummary && !l.fullMark, "請輸入教材標題");
    no(`${at}.title`, l.title.length > LIMITS.title, `標題最多 ${LIMITS.title} 個字`);
    no(`${at}.on`, l.on && !isDay(l.on), "日期不正確");
    const bad = (s: number | null) => s !== null && !(s >= 0 && s <= LIMITS.seconds);
    no(`${at}.start`, bad(l.start) || bad(l.end), "影片的時間要在 24 小時以內");
    no(`${at}.end`, l.start !== null && l.end !== null && l.end <= l.start, "結束時間必須晚於開始時間");
    no(`${at}.files`, l.files.filter((f) => !f.main).length > LIMITS.extras, `每筆教材最多附 ${LIMITS.extras} 個檔案或連結`);
    no(`${at}.files`, l.files.some((f) => f.kind === "link" && !/^https:\/\/[^\s]{3,}$/i.test(f.url ?? "")), "連結要是 https:// 開頭的網址");
    no(`${at}.files`, l.files.some((f) => !f.name.trim()), "請輸入檔案名稱");
    no(`${at}.people`, l.people.some((p) => !p.name.trim() || p.name.length > LIMITS.person || p.title.length > LIMITS.personTitle), `分享人的名字最多 ${LIMITS.person} 個字、傳統職業最多 ${LIMITS.personTitle} 個字`);
    no(`${at}.people`, l.people.length > LIMITS.people, `分享人最多 ${LIMITS.people} 位`);
  }
  return out;
}
/** 這筆教材播幾分鐘（無條件進位）；不知道影片多長就照填的。 */
export function minutesOf(l: Pick<LessonDoc, "start" | "end" | "minutes" | "media">, seconds: number): number {
  if (!l.media || (l.end === null && !seconds)) return Math.max(0, Math.round(l.minutes));
  const len = (l.end ?? seconds) - (l.start ?? 0);
  return len > 0 ? Math.max(1, Math.ceil(len / 60)) : 0;
}
/** 主講一門課一位；主題、總結每個區塊各一個，而且同一筆不能又是主題又是總結。prefer＝這次剛勾的，留它。 */
export function tidyMarks(d: StudioDoc, prefer: (path: string) => boolean = () => false): StudioDoc {
  const out = copy(d);
  const one = (ids: string[], k: "isLead" | "isTopic" | "isSummary") => {
    const on = ids.filter((id) => out.lessons[id]![k]);
    const win = on.find((id) => prefer(`l:${id}.${k}`)) ?? on[0];
    for (const id of on) if (id !== win) out.lessons[id] = { ...out.lessons[id]!, [k]: false };
  };
  const groups = groupsOf(out.order);
  one(groups.flatMap((g) => g.lessons), "isLead");
  for (const g of groups) {
    for (const id of g.lessons) {
      const l = out.lessons[id]!;
      if (l.isTopic && l.isSummary) out.lessons[id] = prefer(`l:${id}.isTopic`) ? { ...l, isSummary: false } : { ...l, isTopic: false };
    }
    if (out.course.listType !== "theme") one(g.lessons, "isTopic");
    one(g.lessons, "isSummary");
  }
  return out;
}

// ───────────── 新的東西 ─────────────
/** 新編號在瀏覽器裡就取好：還沒發布也能排序、搬移，發布之後不用換。 */
export function studioId(kind: "b" | "l" | "f" | "c"): string {
  const s = "abcdefghjkmnpqrstuvwxyz23456789";
  return `${kind}${[...crypto.getRandomValues(new Uint8Array(13))].map((n) => s[n % s.length]).join("")}`;
}
export const isStudioId = (kind: "b" | "l" | "f" | "c", id: string): boolean => new RegExp(`^${kind}[a-z2-9]{13}$`).test(id);
export const blankLesson = (id: string, more: Partial<LessonDoc> = {}): LessonDoc => ({
  id, title: "", media: null, start: null, end: null, minutes: 0, on: null, fullMark: false, asFile: false, isLead: false, isTopic: false, isSummary: false, short: null, openNew: null, cover: null, thumbSec: null, people: [], files: [], ...more,
});
export const blankBlock = (id: string, more: Partial<BlockDoc> = {}): BlockDoc => ({ id, title: "", inSheet: true, cats: [], brands: [], link: null, cover: null, poster: null, ...more });
export const blankCourse = (more: Partial<CourseFields> = {}): CourseFields => ({
  kind: "course", head: "courses", status: "published", title: "", about: "", cats: [], brands: [], series: "", seriesHidden: false, inherit: true, listType: "mixed", hosts: [], guidance: "", scope: "all", minRank: "none", presidentOk: true, inviteOnly: false, enrollOn: false, codeOn: false, inviteCode: "",
  price: 0, priceTba: false, early: null, diamondFree: false, payNote: "", starts: null, ends: null, location: "", noLocation: false, online: false, inDepot: false, ownFiles: false, look: "", download: "", downloadEnrolled: false, chapterCovers: false, blockPhotos: false, showDates: false, sheetStrip: "", tint: "sage",
  url: "", edm: null, cover: null, posters: [], rect: null, viewY: 0, ...more,
});
export const blankDoc = (course: Partial<CourseFields> = {}): StudioDoc => ({ course: blankCourse(course), blocks: {}, lessons: {}, order: [] });
/** 只有杜杜龍（超級管理員）能改的欄位。 */
export const OWNER_FIELDS: ReadonlySet<string> = new Set(["head", "series", "seriesHidden", "inherit", "url", "blockPhotos", "inDepot", "ownFiles"]);

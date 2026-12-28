/**
 * 匯入：影片播放清單（YouTube、乾淨世界）、Google 雲端資料夾、網頁上的檔案。
 * 名稱怎麼取、放在哪個區塊、排在哪裡都在這裡算：畫面上的預覽、按「加入」、每週自動加新的，用同一份。
 */
import { type BlockDoc, blankBlock, blankLesson, type FileDoc, FULL, groupsOf, type LessonDoc, LIMITS, type MediaInfo, minutesOf, type PersonDoc, type StudioDoc, studioId } from "./studio.ts";
import { FILE_KINDS, type FileKind, googleFile, httpsUrl, isFileKind, videoLink, watchUrl } from "./links.ts";
import { sizeText } from "./text.ts";
import { type FoundDir, inSkipped } from "./import-dirs.ts";

/** list＝影片播放清單；drive＝Google 雲端資料夾；page＝一個網頁上的檔案。 */
export type SyncKind = "list" | "drive" | "page";
export const SYNC_KINDS: Record<SyncKind, { label: string; unit: string; icon: string }> = {
  list: { label: "影片播放清單", unit: "支", icon: "ph-film-strip-fill" },
  drive: { label: "雲端資料夾", unit: "個", icon: "ph-folder-open-fill" },
  page: { label: "網頁上的檔案", unit: "個", icon: "ph-globe-bold" },
};
/** date＝日期新的在上面；number＝照名稱開頭的數字，小的在上面。只決定新的放哪裡，原本排好的順序一律不動。 */
export type SyncPlace = "date" | "top" | "end" | "number";
export type SyncRule = {
  /** 教材的名稱：{標題}、{上傳日期}、{年}{月}{日}、{主持}、{括號}，和自己打的字。 */
  name: string;
  /** 標題裡有這些字（有一個就算）才加；空的＝全部。 */
  only: string[];
  /** 只加這幾種檔案（雲端資料夾、網頁上的檔案）；以後自動檢查也照這個；空的＝以前存的，下次檢查時會照已經加進來的那幾種補上。 */
  types: FileKind[];
  /** 不要的資料夾（編號，連同裡面的每一層）；沒有這一項＝全部都要。以後自動檢查也不加。 */
  skipDirs?: string[];
  /** 名稱裡拿掉這些字。 */
  drop: string[];
  /** 名稱開頭的國字數字改成 1、2、3。 */
  digits: boolean;
  /** 在網站上直接播；不是的話，點了開 YouTube。 */
  inApp: boolean;
  place: SyncPlace;
  /** 自動分區塊：每一年、每一個月一區。 */
  split: "" | "year" | "month";
  /** 每個月一門課：新影片放進同系列「名稱＋2026年12月」那一門，還沒有就照這張卡開一門。 */
  monthly: boolean;
};
export const SYNC_TITLE = "{標題}";
export const SYNC_UPLOADED = "{上傳日期}";
export const blankSync = (): SyncRule => ({ name: SYNC_TITLE, only: [], types: [], drop: [], digits: false, inApp: true, place: "date", split: "", monthly: false });
const words = (v: unknown): string[] => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 20);
/** 不管收到什麼都整理成一份能用的規則。 */
export function cleanSync(v: unknown): SyncRule {
  const r = (v ?? {}) as Partial<SyncRule>;
  const one = <T extends string>(x: unknown, list: readonly T[]): T => (list.includes(x as T) ? (x as T) : list[0]!);
  const dirs = [...new Set((Array.isArray(r.skipDirs) ? r.skipDirs : []).filter((x): x is string => typeof x === "string" && /^(\.|[\w-]{5,100})$/.test(x)))].slice(0, 500);
  return { ...(dirs.length ? { skipDirs: dirs } : {}), name: String(r.name ?? "").trim().slice(0, 120) || SYNC_TITLE, only: words(r.only), types: [...new Set((Array.isArray(r.types) ? r.types : []).filter(isFileKind))], drop: words(r.drop), digits: r.digits === true, inApp: r.inApp !== false, place: one(r.place, ["date", "top", "end", "number"]), split: one(r.split, ["", "year", "month"]), monthly: r.monthly === true };
}

/** 清單、資料夾、網頁裡的一個。ref＝在那邊的編號（yt:…、gj:…、drive:…、page:名稱），用來認出「這個加過了」。 */
export type FoundItem = {
  ref: string;
  title: string;
  on: string | null;
  media: MediaInfo | null;
  file: FileDoc | null;
  /** 原本是哪一種檔案（PowerPoint、PDF…）；影片沒有。 */
  what?: FileKind;
  people: PersonDoc[];
  /** 同一支影片已經在哪一張別的卡（卡片名稱）；沒有是空白。 */
  same: string;
  /** 在雲端資料夾的哪裡：從外到內經過的資料夾（編號）。裡面沒有別的資料夾就沒有這一項。 */
  at?: string[];
  /** 這張卡已經有了。 */
  have: boolean;
  /** 這張卡加過、後來刪掉了（或合併時決定不要）：預設不勾。 */
  gone: boolean;
};
export type FoundList = { kind: SyncKind; ref: string; url: string; name: string; items: FoundItem[]; /** 雲端資料夾裡面的資料夾，照樹的順序；只有一層就沒有這一項。 */ dirs?: FoundDir[]; /** 有幾個讀不到、為什麼。 */ note: string; /** 已經設好的那一份：裡面哪幾個（ref）是它自己加進來、現在還在的。 */ mine?: string[] };

/** 這個網址是不是一整份的：播放清單、雲端資料夾。 */
export function listLink(input: string): { kind: "list" | "drive"; ref: string; url: string } | null {
  const v = videoLink(input);
  if (v?.type === "youtube-list") return { kind: "list", ref: v.ref, url: `https://www.youtube.com/playlist?list=${v.ref}` };
  if (v?.type === "gj-list") return { kind: "list", ref: v.ref, url: httpsUrl(input)?.toString() ?? `https://www.ganjingworld.com/playlist/${v.ref}` };
  const u = httpsUrl(input);
  const folder = u?.hostname === "drive.google.com" ? /\/folders\/([\w-]{10,})/.exec(u.pathname)?.[1] : null;
  return folder ? { kind: "drive", ref: folder, url: `https://drive.google.com/drive/folders/${folder}` } : null;
}

// ───────────── 名稱 ─────────────
/** 檔名開頭就寫了日期（「2026-12-21 | 產品培訓」）：那才是這份資料的日期，不是放上雲端那一天。 */
export function dayIn(name: string): string | null {
  const m = /^\s*(20\d{2})([-./年])(\d{1,2})[-./月](\d{1,2})(?!\d)/.exec(name);
  if (!m) return null;
  const at = `${m[1]}-${m[3]!.padStart(2, "0")}-${m[4]!.padStart(2, "0")}`;
  const t = Date.parse(`${at}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(at) ? at : null;
}
const CN: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/** 國字數字 → 數字（到九百九十九）。 */
export function cnNumber(s: string): number | null {
  let [total, cur] = [0, 0];
  for (const ch of s) {
    if (ch in CN) cur = CN[ch]!;
    else if (ch === "十") (total += (cur || 1) * 10), (cur = 0);
    else if (ch === "百") (total += (cur || 1) * 100), (cur = 0);
    else return null;
  }
  return total + cur;
}
// 後面要接分隔符號才算數字，「一場夢」「三年」這種不會被改掉。
const LEAD = /^\s*([零〇一二兩三四五六七八九十百]+)(?=\s*[：:｜|、.．,，\s])/;
/** 名稱開頭的數字；沒有回 null。 */
export function leadNumber(title: string): number | null {
  const m = /^\D{0,1}(\d{1,6})/.exec(title.trim());
  const cn = LEAD.exec(title);
  return m ? Number(m[1]) : cn ? cnNumber(cn[1]!) : null;
}
/** 標題裡寫的日期優先，沒有寫才用影片（檔案）的日期。 */
function whenOf(title: string, on: string | null): { y: string; m: string; d: string } {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(on ?? "");
  const said = /(\d{4})\s*年\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*[日號])?/.exec(title) ?? /^(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])?(?!\d)/.exec(title.trim());
  const n = (x: string | undefined) => (x ? String(Number(x)) : "");
  if (!said) return { y: day?.[1] ?? "", m: n(day?.[2]), d: n(day?.[3]) };
  // 標題只寫到月份：影片剛好是那個月上傳的才補日。
  return { y: said[1]!, m: n(said[2]), d: said[3] ? n(said[3]) : day && Number(day[2]) === Number(said[2]) ? n(day[3]) : "" };
}
/** 一個東西照規則叫什麼名字。沒有值的格子連同後面的「年、月、日」一起省略；{主持}、{括號} 沒有時，外面的括號也不留。 */
export function syncName(rule: Pick<SyncRule, "name" | "drop" | "digits">, x: Pick<FoundItem, "title" | "on">): string {
  const title = x.title.replace(/\s+/g, " ").trim();
  const { y, m, d } = whenOf(title, x.on);
  const host = /主持(?:人)?\s*[:：]?\s*([^\s（）()【】[\]|｜,，、/／\-－—~～]{1,8})/.exec(title)?.[1] ?? "";
  const inner = /[（(]([^（）()]*)[）)]/.exec(title)?.[1]?.trim() ?? "";
  const up = /^(\d{4})-(\d{2})-(\d{2})/.exec(x.on ?? "");
  let out = rule.name
    .replace(/[（(][^（）()]*\{主持\}[^（）()]*[）)]/g, (s) => (host ? s : ""))
    .replaceAll(SYNC_UPLOADED, up ? `${up[1]}年${Number(up[2])}月${Number(up[3])}日` : "")
    .replace(/\{年\}\s*年?/g, y ? `${y}年` : "")
    .replace(/\{月\}\s*月?/g, m ? `${m}月` : "")
    .replace(/\{日\}\s*[日號]?/g, d ? `${d}日` : "")
    .replaceAll("{主持}", host)
    .replaceAll("{括號}", inner ? `（${inner}）` : "")
    .replaceAll(SYNC_TITLE, title);
  for (const w of rule.drop) out = out.replaceAll(w, "");
  out = out.replace(/\s+/g, " ").trim();
  if (rule.digits) out = out.replace(LEAD, (s, cn: string) => s.replace(cn, String(cnNumber(cn) ?? cn)));
  return (out || title).slice(0, LIMITS.title);
}
/** 一批東西的名稱：重複的（和卡裡原本的、或彼此）後面加「（12/6）」，才分得出來；規則本來就寫到日的不加。 */
export function syncNames(rule: SyncRule, items: readonly Pick<FoundItem, "title" | "on">[], had: ReadonlySet<string> = new Set()): string[] {
  const base = items.map((x) => syncName(rule, x));
  const count = new Map<string, number>();
  for (const n of base) count.set(n, (count.get(n) ?? 0) + 1);
  const daily = rule.name.includes("{日}") || rule.name.includes(SYNC_UPLOADED);
  return base.map((n, i) => {
    const day = /^\d{4}-(\d{2})-(\d{2})/.exec(items[i]!.on ?? "");
    return daily || !day || (count.get(n)! < 2 && !had.has(n)) ? n : `${n.slice(0, LIMITS.title - 8)}（${Number(day[1])}/${Number(day[2])}）`;
  });
}
type Wants = Pick<SyncRule, "only" | "types" | "skipDirs">;
/** Google 自己的線上文件：不是檔案，沒有檔案大小，多半只是公告文字。 */
const ONLINE: ReadonlySet<FileKind> = new Set(["google_docs", "google_slides", "google_sheets", "google_forms", "google_drive"]);
export const isOnlineKind = (k: FileKind | undefined): boolean => !!k && ONLINE.has(k);
/** 沒有特別挑檔案類型時要哪些：有真的檔案，線上文件就不要（要自己勾才加，杜杜龍 2026-12-27）；整份都是線上文件才全部要。 */
const usual = <T extends { what?: FileKind }>(items: readonly T[]): readonly T[] => ((real) => (real.length ? real : items))(items.filter((x) => !isOnlineKind(x.what)));
/** 照規則要加的：檔案類型對、標題有那些字、不在不要的資料夾裡。items 要給整份，不可以先篩過。 */
export const wanted = <T extends Pick<FoundItem, "title" | "what" | "at">>(items: readonly T[], { only, types, skipDirs }: Wants): T[] =>
  (types.length ? items.filter((x) => !!x.what && types.includes(x.what)) : usual(items)).filter((x) => (!only.length || only.some((w) => x.title.includes(w))) && !inSkipped(x, skipDirs));
/** 檔案類型的名稱（挑檔案時用）：簡報寫 PPTX，才不會和 Google 簡報搞混。 */
export const typeLabel = (k: FileKind): string => (k === "ppt" ? "PPTX 簡報" : k === "file" ? "其他檔案" : k === "google_drive" ? "其他線上文件" : FILE_KINDS[k].label);
/** 是哪一種、多大：「PPTX 簡報・12.0 MB」；線上文件說清楚沒有大小，才不會以為檔案壞了。 */
export const typeAndSize = (k: FileKind, size: number): string => (isOnlineKind(k) ? `${typeLabel(k)}（線上文件，沒有檔案大小）` : [typeLabel(k), sizeText(size)].filter(Boolean).join("・"));
/** 這一份裡有哪幾種檔案、各幾個，多的在前面。選過、但現在一個都沒有的也列出來，才取消得掉。 */
export function typesIn(items: readonly Pick<FoundItem, "what">[], picked: readonly FileKind[] = []): { key: FileKind; label: string; count: number }[] {
  const n = new Map<FileKind, number>();
  for (const { what } of items) if (what) n.set(what, (n.get(what) ?? 0) + 1);
  for (const k of picked) if (!n.has(k)) n.set(k, 0);
  return [...n].map(([key, count]) => ({ key, label: typeLabel(key), count })).sort((a, b) => b.count - a.count);
}
/** 畫面上現在勾著哪幾種：挑過照挑的，沒挑過就是「有真的檔案時，線上文件不勾」。 */
export const typesOn = (all: readonly FileKind[], types: readonly FileKind[]): FileKind[] => (types.length ? [...types] : usual(all.map((what) => ({ what }))).map((x) => x.what));
/** 這一份裡有哪幾種檔案。 */
const kindsIn = (items: readonly Pick<FoundItem, "what">[]): FileKind[] => [...new Set(items.flatMap((x) => x.what ?? []))];
/**
 * 一開始先勾哪幾種：現在看到的每一種（線上文件除外）。一定存成清單，不可以存空的：
 * 那時候裡面的資料夾可能還沒讀到，存空的，以後多出來的圖片、Word 會全部自己跑進來（杜杜龍 2026-12-28 遇到過，一次多了 305 個）。
 */
export const firstTypes = (items: readonly Pick<FoundItem, "what">[]): FileKind[] => typesOn(kindsIn(items), []);
/** 以前存成空的那幾份：照這張卡裡已經有的那幾種檔案定下來；一個都還沒加過，才照現在看到的。 */
export function settledTypes(items: readonly FoundItem[], doc: Pick<StudioDoc, "order" | "lessons">, known: ReadonlyMap<string, SyncMark>): FileKind[] {
  const here = refsIn(doc);
  const had = kindsIn(items.filter((x) => here.has(x.ref) || !!doc.lessons[known.get(x.ref)?.lesson ?? ""]));
  return had.length ? had : firstTypes(items);
}

// ───────────── 變成教材、放進卡裡 ─────────────
/** 這種影片可以選「直接在網站上播」或「點了開原本的網站」。 */
export const canLeave = (m: Pick<MediaInfo, "type"> | null | undefined): boolean => m?.type === "youtube" || m?.type === "gj";
/** 不在網站上播：影片換成一個連結，點了開原本的網站。 */
export const outside = (l: LessonDoc, m: Pick<MediaInfo, "type" | "ref">): LessonDoc => ({
  ...l, media: null, start: null, end: null, thumbSec: null,
  files: [{ id: studioId("f"), main: true, name: l.title, kind: "link", type: m.type === "gj" ? "ganjing" : "youtube", key: null, hash: null, url: watchUrl(m.type, m.ref), size: 0, mime: "" }, ...l.files.filter((f) => !f.main)],
});
/** 影片：在網站上播，或（不在網站上播時）變成一個連結。 */
export function lessonFrom(x: FoundItem, title: string, rule: Pick<SyncRule, "inApp">): LessonDoc {
  const base = blankLesson(studioId("l"), { title, on: x.on, people: x.people, files: x.file ? [{ ...x.file, id: studioId("f") }] : [] });
  if (!x.media) return base;
  const min = minutesOf({ media: x.media.id, start: null, end: null, minutes: 0 }, x.media.seconds);
  if (rule.inApp && !x.media.dead) return { ...base, media: x.media.id, minutes: min };
  return { ...outside(base, x.media), minutes: min };
}
const YEAR = /^(\d{4})\s*年$/;
const MONTH = /^(\d{4})\s*年\s*(\d{1,2})\s*月$/;
/** 這張卡是不是照年份、月份分區塊（有任何一區的名稱是「2026年」「2026年12月」就算）。 */
export function splitOf(doc: Pick<StudioDoc, "blocks">): SyncRule["split"] {
  const names = Object.values(doc.blocks).filter((b) => !b.link).map((b) => b.title.trim());
  return names.some((n) => MONTH.test(n)) ? "month" : names.some((n) => YEAR.test(n)) ? "year" : "";
}
/** 區塊名稱 → 可以比先後的字（2026-12）；不是年月的回空白。 */
const stampOf = (title: string): string => {
  const m = MONTH.exec(title.trim());
  return m ? `${m[1]}-${m[2]!.padStart(2, "0")}` : (YEAR.exec(title.trim())?.[1] ?? "");
};
const newest = (a: LessonDoc, b: LessonDoc): number => (b.on ?? "").localeCompare(a.on ?? "");

/** 放進這一區的第幾個。 */
function spot(doc: StudioDoc, ids: readonly string[], l: LessonDoc, place: SyncPlace): number {
  const before = (test: (x: LessonDoc) => boolean): number => {
    const i = ids.findIndex((id) => doc.lessons[id] && test(doc.lessons[id]!));
    return i < 0 ? ids.length : i;
  };
  if (place === "number") {
    const n = leadNumber(l.title);
    return n === null ? ids.length : before((x) => (leadNumber(x.title) ?? Infinity) > n);
  }
  return place === "end" || (place === "date" && !l.on) ? ids.length : place === "top" ? 0 : before((x) => (x.on ?? "") < l.on!);
}
/**
 * 把一批新教材放進卡裡。原本的教材一個都不會移動。
 * 順序：自動分年月（規則選的，或這張卡本來就這樣分）→ 指定的區塊 → 沒有分區塊的那一段。
 */
export function putInto(doc: StudioDoc, fresh: readonly LessonDoc[], rule: Pick<SyncRule, "place" | "split">, block: string): StudioDoc {
  const groups = groupsOf(doc.order).map((g) => ({ block: g.block, lessons: [...g.lessons] }));
  const blocks: Record<string, BlockDoc> = { ...doc.blocks };
  const next: StudioDoc = { ...doc, blocks, lessons: { ...doc.lessons, ...Object.fromEntries(fresh.map((l) => [l.id, l])) } };
  const own = groups.some((g) => g.block === block && block && block !== FULL && !blocks[block]?.link);
  const split = rule.split || (own || rule.place !== "date" ? "" : splitOf(doc));
  const dated = () => groups.filter((g) => stampOf(blocks[g.block]?.title ?? ""));
  const home = (l: LessonDoc): { block: string; lessons: string[] } => {
    if (split) {
      const stamp = l.on ? l.on.slice(0, split === "year" ? 4 : 7) : stampOf(blocks[dated()[0]?.block ?? ""]?.title ?? "");
      if (stamp) {
        const had = groups.find((g) => stampOf(blocks[g.block]?.title ?? "") === stamp);
        if (had) return had;
        const b = blankBlock(studioId("b"), { title: stamp.length === 4 ? `${stamp}年` : `${stamp.slice(0, 4)}年${Number(stamp.slice(5))}月` });
        blocks[b.id] = b;
        const made = { block: b.id, lessons: [] as string[] };
        // 新的年月排在比它舊的前面；都比它新就接在最後一個年月後面；完整版永遠最後。
        const older = groups.findIndex((g) => (stampOf(blocks[g.block]?.title ?? "") || "9") < stamp);
        const last = groups.map((g) => !!stampOf(blocks[g.block]?.title ?? "")).lastIndexOf(true);
        const full = groups.findIndex((g) => g.block === FULL);
        groups.splice(older >= 0 ? older : last >= 0 ? last + 1 : full >= 0 ? full : groups.length, 0, made);
        return made;
      }
    }
    return groups.find((x) => x.block === (own ? block : "")) ?? groups[0]!;
  };
  // 新的先放：同一天的照原本的先後；放最上面的倒著放，最新的才會在最上面。
  const list = rule.place === "number" ? [...fresh] : [...fresh].sort(newest);
  for (const l of rule.place === "top" ? list.reverse() : list) {
    const g = home(l);
    g.lessons.splice(spot(next, g.lessons, l, rule.place), 0, l.id);
  }
  next.order = groups.flatMap((g) => [...(g.block ? [`#${g.block}`] : []), ...g.lessons]);
  return next;
}

/** 這張卡已經有哪些：ref → 教材編號（同一支切成好幾段時，給第一段）。 */
export function refsIn(doc: Pick<StudioDoc, "order" | "lessons">): Map<string, string> {
  const out = new Map<string, string>();
  const add = (ref: string | null, id: string) => void (ref && !out.has(ref) && out.set(ref, id));
  for (const l of groupsOf(doc.order).flatMap((g) => g.lessons.map((id) => doc.lessons[id]).filter((x): x is LessonDoc => !!x))) {
    add(l.media, l.id);
    const main = l.files.find((f) => f.main) ?? l.files[0];
    const v = main?.url ? videoLink(main.url) : null;
    add(v?.type === "youtube" ? `yt:${v.ref}` : v?.type === "gj" ? `gj:${v.ref}` : null, l.id);
    add(main?.url ? driveRef(main.url) : null, l.id);
    if (main?.kind === "link") add(`page:${main.name}`, l.id);
  }
  return out;
}
const driveRef = (url: string): string | null => ((g) => g && `drive:${g.id}`)(googleFile(url));
/** 加過的紀錄：是哪一筆教材（空白＝決定不要的）、當時自動取的名稱。 */
export type SyncMark = { ref: string; lesson: string | null; name: string };
export type SyncTaken = { doc: StudioDoc; marks: SyncMark[]; added: LessonDoc[]; renamed: number };
/**
 * 把一份清單加進卡裡：已經有的不重複加、刪掉過的不加回來、其他的照規則取名和排位置。
 * 規則改過時，名稱「還是當時自動取的」才跟著改；有人自己改過名稱的不動。
 */
export function takeIn(doc: StudioDoc, items: readonly FoundItem[], rule: SyncRule, block: string, known: ReadonlyMap<string, SyncMark> = new Map()): SyncTaken {
  const want = wanted(items, rule);
  const here = refsIn(doc);
  const lessonOf = (ref: string): LessonDoc | undefined => doc.lessons[here.get(ref) ?? ""] ?? doc.lessons[known.get(ref)?.lesson ?? ""];
  const mine = new Set(want.flatMap((x) => lessonOf(x.ref)?.id ?? []));
  const names = syncNames(rule, want, new Set(Object.values(doc.lessons).filter((l) => !mine.has(l.id)).map((l) => l.title)));
  const lessons = { ...doc.lessons };
  const [marks, added]: [SyncMark[], LessonDoc[]] = [[], []];
  let renamed = 0;
  want.forEach((x, i) => {
    const [name, had, l] = [names[i]!, known.get(x.ref), lessonOf(x.ref)];
    if (!l && had) return;
    if (!l) {
      const made = lessonFrom(x, name, rule);
      added.push(made);
      marks.push({ ref: x.ref, lesson: made.id, name });
      return;
    }
    const auto = !!had && had.name === l.title && l.title !== name;
    const url = x.ref.startsWith("page:") ? (x.file?.url ?? null) : null; // 官方重新上傳會換網址
    const moved = !!url && l.files.some((f) => f.main && f.kind === "link" && f.url !== url);
    if (auto) renamed++;
    // 以前只看網址認不出種類的（PDF 寫成雲端硬碟、PPTX 寫成 Google 簡報）：來源說了是什麼，就改對。
    const type = x.media ? undefined : x.what;
    const files = l.files.map((f) => (f.main && f.kind === "link" ? { ...f, ...(moved ? { url } : {}), ...(type ? { type } : {}) } : f));
    if (auto || moved || files.some((f, i) => f.type !== l.files[i]!.type)) lessons[l.id] = { ...l, title: auto ? name : l.title, files };
    if (!had || had.lesson !== l.id || auto) marks.push({ ref: x.ref, lesson: l.id, name });
  });
  return { doc: putInto({ ...doc, lessons }, added, rule, block), marks, added, renamed };
}

// ───────────── 網址 ─────────────
/** 一份設好的匯入。 */
export type SyncRow = {
  id: string;
  kind: SyncKind;
  url: string;
  label: string;
  course: { id: string; title: string; path: string } | null;
  block: { id: string; title: string } | null;
  rule: SyncRule;
  /** 幾天自動檢查一次；0＝不自動。 */
  every: number;
  /** 每週固定哪一天（0＝星期日）；null＝不指定。 */
  weekday: number | null;
  nextAt: string | null;
  last: { at: string; ok: boolean; added: number; total: number; note: string } | null;
  /** 加過的裡面，後來被刪掉的有幾個（不會再加回來）。 */
  gone: number;
  /** 每一次加了幾個、現在還在的有幾個，新的在前；每一次都可以整次拿掉。 */
  batches: SyncBatch[];
  ver: string;
};
/** at＝那一次的時間（也是它的編號）；first＝其中一個的名稱。 */
export type SyncBatch = { at: string; n: number; first: string };
/** POST /imports/syncs/:id/out：at＝拿掉那一次加的；other＝拿掉不是打勾的檔案類型。 */
export type SyncOut = { at: string } | { other: true };
export type SyncOutDone = { n: number; undo: { id: string; label: string } | null };
/** 這一份已經加進來、但現在沒有打勾的那幾種。 */
export const strays = <T extends Pick<FoundItem, "ref" | "what">>(items: readonly T[], types: readonly FileKind[], mine: ReadonlySet<string>): T[] => (types.length ? items.filter((x) => x.what && !types.includes(x.what) && mine.has(x.ref)) : []);
export type SyncEdit = { label: string; block: string; rule: SyncRule; every: number; weekday: number | null };
/** 新增：skip＝這次沒有勾的，以後自動檢查也不加。 */
export type SyncNew = SyncEdit & { url: string; course: string; skip: string[] };
export type SyncDone = { item: SyncRow; added: number; undo: { id: string; label: string } | null };
export const SYNC_EVERY = [
  { key: "1", label: "每天" },
  { key: "7", label: "每週" },
  { key: "14", label: "兩週" },
  { key: "30", label: "每月" },
  { key: "0", label: "不要" },
] as const;
export const SYNC_WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"] as const;
export const syncEvery = (every: number, weekday: number | null): string => (!every ? "不自動檢查" : weekday !== null && every === 7 ? `每週${SYNC_WEEKDAYS[weekday]}自動檢查` : `${SYNC_EVERY.find((e) => e.key === String(every))?.label ?? `每 ${every} 天`}自動檢查`);

/** 重複的影片：兩筆教材，等人決定留哪一邊。 */
export type DupSide = { id: string; title: string; course: { id: string; title: string; path: string }; media: MediaInfo; on: string | null; people: string[]; likes: number; comments: number; files: number };
/** same＝同一支影片；stills＝畫面一樣（傳了兩次）；title＝片長和標題一樣。 */
export type DupPair = { id: string; why: "same" | "stills" | "title"; at: string; a: DupSide; b: DupSide };
export type DupDone = { id: string; note: string; at: string; /** 兩邊都留的可以改回來再決定。 */ both: boolean };
export type DupView = { open: DupPair[]; done: DupDone[] };

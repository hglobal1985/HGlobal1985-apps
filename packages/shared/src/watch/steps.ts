/** 課程頁的清單要顯示的字。App 和伺服器先畫的第一個畫面用同一份，換手時才不會跳字（測試看 apps/app/tests/course-page.test.ts）。 */
import { SOON } from "../asks.ts";
import type { Who } from "../content.ts";
import { hasPages } from "../docs.ts";
import { FILE_KINDS, type FileKind } from "../links.ts";
import { shortRank, titlesOf } from "../rank-short.ts";
import { sizeText } from "../text.ts";
import { dayText } from "../time.ts";
import type { CoursePage, PageBlock, PageLesson, PagePerson } from "./course.ts";
import { FULL_BLOCK } from "../full.ts";
import { headFacts } from "../title-block.ts";
import { longText } from "./course.ts";
import { isAhead } from "./when.ts";

/** 第幾次輪到的傳統職業。 */
const nth = (titles: readonly string[], turn: number): string => titles[turn % Math.max(1, titles.length)] ?? "";
type Names = ReadonlyMap<string, PagePerson>;
type Line = { host: boolean; names: string[]; rank: string; titles: string[] };
/** 一位一行；夫妻一起上台合成一行。順序照後台排的。 */
function linesOf(list: readonly Who[], people: Names): Line[] {
  const used = new Set<string>();
  const out: Line[] = [];
  for (const w of list) {
    if (used.has(w.id)) continue;
    used.add(w.id);
    const mate = list.find((x) => x.id !== w.id && x.id === people.get(w.id)?.spouse && x.role === w.role && !used.has(x.id));
    if (mate) used.add(mate.id);
    const both = mate ? [w, mate] : [w];
    out.push({ host: w.role === "host", names: both.map((x) => x.name), rank: [...new Set(both.map((x) => shortRank(x.rank)).filter(Boolean))].join("／"), titles: [...new Set(both.flatMap((x) => titlesOf(x.title)))] });
  }
  return out;
}
/** 夫妻中間的愛心：小的、照字的顏色（後面那個看不見的字是「不要變成彩色大顆的」，杜杜龍 2026-12-31）。 */
export const HEART = "♥\uFE0E";
/** 要輪播嗎：有哪一行的傳統職業不只一個（自己有好幾個、或夫妻兩個人的）。 */
export const hasTurns = (list: readonly Who[], people: Names): boolean => linesOf(list, people).some((x) => x.titles.length > 1);
/**
 * 一筆教材的上台者，一位一行（杜杜龍 2026-12-30）：「姓名・獎銜・傳統職業」；夫妻合成一行「甲♥乙」（愛心用小的那一種，杜杜龍 2026-12-31）。主持人前面加「主持」。
 * 獎銜寫簡稱、傳統職業照原文；一行有好幾個傳統職業時（包括夫妻兩個人的）turn 每秒加一，輪流出現。
 */
export const speakerLines = (list: readonly Who[], people: Names, turn = 0): string[] =>
  linesOf(list, people).map((x) => `${x.host ? "主持 " : ""}${[x.names.join(HEART), x.rank, nth(x.titles, turn)].filter(Boolean).join("・")}`);
/** 排成一行（縮圖的卡片）。 */
export const speakersOf = (list: readonly Who[], people: Names): string => speakerLines(list, people).join("、");
/** 課程、系列最上面那一排數字（寫法、順序在 ../title-block.ts）。活動還沒開始、或一筆教材都沒有的，整排不寫（杜杜龍 2026-12-29）。 */
export const factsOf = ({ card, views, follow }: { card: { lessons: number; minutes: number; starts?: string | null }; views: number; follow: { n: number } }): string[] =>
  !card.lessons || isAhead({ starts: card.starts ?? null }) ? [] : headFacts({ lessons: card.lessons, minutes: card.minutes, views, fans: follow.n });

export type Shown = PageBlock & { rows: PageLesson[]; /** 「附件」分頁裡的那一塊。 */ files?: true };
/** 照順序分成幾塊；完整版影片全部集中成一塊，排在最後。沒有區塊的（title 空白）直接列，不寫標題（杜杜龍 2026-12-31）。 */
export function blocksOf(page: CoursePage): Shown[] {
  const by = new Map(page.lessons.map((l) => [l.id, l]));
  const list = page.blocks.map((b): Shown => ({ ...b, rows: b.lessons.flatMap((id) => by.get(id) ?? []) }));
  const full = page.full.flatMap((id) => by.get(id) ?? []);
  return full.length ? [...list, { id: "full", no: null, title: FULL_BLOCK, seconds: full.reduce((n, l) => n + l.seconds, 0), from: null, lessons: page.full, rows: full }] : list;
}
/** 判斷放哪一個分頁要看的那幾樣：課程頁的一筆、編輯畫面的一筆都可以。 */
type Filed = { asFile?: boolean; media: string | null; files: readonly { type: string }[] };
/** 列在「附件」，不列在「列表」「縮圖」的：只有檔案、不能直接播的（PDF、簡報、連結…），和編輯的人指定放在附件的影片。 */
export const onlyFiles = (l: Filed): boolean => !!l.asFile || (!l.media && l.files.length > 0 && !l.files.some((f) => f.type === "video" || f.type === "audio"));
/** 「列表」「縮圖」要列的：只放影片和聲音，附檔一律不列（杜杜龍 2026-12-31）；整塊都是檔案的那一塊也不出現。 */
export const playBlocks = (blocks: readonly Shown[]): Shown[] => blocks.map((b) => (b.rows.some(onlyFiles) ? { ...b, rows: b.rows.filter((l) => !onlyFiles(l)) } : b)).filter((b, i) => b.rows.length > 0 || !blocks[i]!.rows.length);
/** 「附件」裡有沒有這一筆：有檔案的，和放在附件的影片。 */
export const inFiles = (l: Filed): boolean => l.files.length > 0 || !!l.asFile;
/** 「附件」要列的那幾塊；時間只算放在附件的影片（不然會寫成整塊的）。 */
export const fileBlocks = (blocks: readonly Shown[]): Shown[] => blocks.map((b) => ({ ...b, files: true as const, rows: b.rows.filter(inFiles), seconds: b.rows.reduce((n, l) => n + (l.asFile ? l.seconds : 0), 0) })).filter((b) => b.rows.length);
/** 這一列可以直接播：大頭照中間疊播放鈕。 */
export const canPlay = (l: PageLesson): boolean => ["play", "sound"].includes(kindOf(l)) && l.gate.open;
/** 區塊標題下面：「8 堂・約 3 小時」；看完幾堂不寫（杜杜龍 2026-12-30）。「附件」寫幾份。 */
export function blockNote(b: Shown): string {
  if (b.files) return [`${b.rows.reduce((n, l) => n + l.files.length + (l.asFile ? 1 : 0), 0)} 份`, longText(b.seconds)].filter(Boolean).join("・");
  const media = b.rows.filter((l) => l.media && !l.asFile);
  return [`${b.rows.length} ${media.length ? "堂" : "份"}`, longText(b.seconds)].filter(Boolean).join("・");
}
/**
 * 一種看法一開始要展開哪幾塊（杜杜龍 2027-01-01：每個分頁都自動展開第一個區塊）。blocks＝這一種看法要列的（playBlocks、fileBlocks）。
 * 網址指定了那一塊、那一堂，就只打開那一塊；沒有分區塊的（只有沒有區塊的和完整版）全部列出來。
 */
export function openAtFirst(blocks: readonly Shown[], asked: { block: string | null; lesson: string | null }): Set<string> {
  if (!blocks.some((b) => b.id !== "" && b.id !== "full")) return new Set(blocks.map((b) => b.id));
  const hit = blocks.filter((b) => (asked.lesson !== null && b.rows.some((l) => l.id === asked.lesson)) || (asked.block !== null && (String(b.no) === asked.block || b.id === asked.block)));
  return new Set((hit.length ? hit : blocks.filter((b) => b.title).slice(0, 1)).map((b) => b.id));
}

/** 沒有影音的教材，看第一個檔案是什麼。 */
export function kindOf(l: PageLesson): "play" | "sound" | "file" | "image" {
  const own = l.media ? null : l.files.find((f) => f.type === "video" || f.type === "audio")?.type;
  return l.media === "audio" || own === "audio" ? "sound" : l.media || own ? "play" : l.files[0]?.type === "image" ? "image" : "file";
}
export const typeLabel = (t: string): string => (FILE_KINDS as Record<string, { label: string }>)[t as FileKind]?.label ?? "檔案";
const MARKS: [key: keyof PageLesson["marks"], label: string][] = [["lead", "主講"], ["topic", "主題"], ["summary", "總結"], ["short", "短片"]];
/** 教材列的小字：「主題・111 分鐘」；只有檔案的寫多大。附件是哪一種用圖示表示，不寫字（杜杜龍 2026-12-29）；看到第幾成看大頭照的外框就知道，也不寫（2026-12-30）。 */
export function noteOf(l: PageLesson, { date = false }: { date?: boolean } = {}): string {
  const files = l.media || !l.files.length ? "" : l.files.length === 1 ? sizeText(l.files[0]!.size) : `${l.files.length} 個檔案`;
  return [...MARKS.filter(([k]) => l.marks[k]).map(([, label]) => label), date ? dayText(l.on) : "", l.media ? longText(l.seconds) : "", files].filter(Boolean).join("・");
}

/** 課程頁的教材可以怎麼排。照順序時分區塊，其他排成一整串。 */
export const SORTS = { set: "照課程的順序", new: "日期新的在前", old: "日期舊的在前", rest: "還沒看完的在前", like: "最多讚的在前" } as const;
export type SortKey = keyof typeof SORTS;
/** 只看哪一種（以前課程頁上的那排眼睛）。 */
export const ONLY = { lead: "主講", topic: "主題", summary: "總結", short: "短片", file: "有檔案的" } as const;
export type OnlyKey = keyof typeof ONLY;
const isOnly = (l: PageLesson, k: OnlyKey): boolean => (k === "file" ? inFiles(l) : l.marks[k]);
/** 這門課真的有的那幾種；全部都是同一種的不用挑。 */
export const onlyIn = (list: readonly PageLesson[]): OnlyKey[] => (Object.keys(ONLY) as OnlyKey[]).filter((k) => list.some((l) => isOnly(l, k)) && !list.every((l) => isOnly(l, k)));
export type Picking = { q: string; sort: SortKey; who: string; only: OnlyKey | "" };
export const NO_PICK: Picking = { q: "", sort: "set", who: "", only: "" };
/** 教材多到要找的時候，才放「找教材」那一列。 */
export const MANY_LESSONS = 8;
const plainOf = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
/** 照打的字、只看某一位、只看某一種、排序挑出來；都沒有動就是 null（照平常分區塊）。 */
export function pickRows(blocks: readonly Shown[], { q, sort, who, only }: Picking): PageLesson[] | null {
  const words = q.trim().split(/\s+/).map(plainOf).filter(Boolean);
  if (!words.length && sort === "set" && !who && !only) return null;
  const all = blocks.flatMap((b) => b.rows.map((l, i) => ({ l, i, text: plainOf([l.title, b.title, ...l.people.flatMap((w) => [w.name, w.rank, w.title]), ...l.files.map((f) => f.name)].join("\n")) })));
  const list = all.filter((x) => words.every((w) => x.text.includes(w)) && (!who || x.l.people.some((w) => w.id === who)) && (!only || isOnly(x.l, only)));
  const day = (l: PageLesson) => l.on ?? "";
  const by: Record<SortKey, (a: PageLesson, b: PageLesson) => number> = {
    set: () => 0,
    new: (a, b) => day(b).localeCompare(day(a)),
    old: (a, b) => Number(!day(a)) - Number(!day(b)) || day(a).localeCompare(day(b)),
    rest: (a, b) => Number(!!a.my?.done) - Number(!!b.my?.done),
    like: (a, b) => b.likes - a.likes,
  };
  return list.map((x) => x.l).sort(by[sort]);
}
/** 這一筆可以整理重點、出小測驗、問 AI：有整段逐字稿，或附了可以讀字的文件。 */
export const canCards = (l: Pick<PageLesson, "said" | "files">): boolean => l.said || l.files.some((f) => f.kind === "file" && hasPages(f.type));
/** 課程頁「AI」分頁暫時不能按的原因；undefined＝可以按。App 和伺服器先畫的版本共用。 */
export function aiOff(page: CoursePage, at: PageLesson | undefined): string | undefined {
  if (at && !at.gate.open) return "可以看這一筆的人，才能用 AI";
  return (at && canCards(at)) || page.lessons.some((l) => l.said) ? undefined : SOON;
}

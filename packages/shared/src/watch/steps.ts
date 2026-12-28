/** 課程頁的清單要顯示的字。App 和伺服器先畫的第一個畫面用同一份，換手時才不會跳字（測試看 apps/app/tests/course-page.test.ts）。 */
import { SOON } from "../asks.ts";
import type { Who } from "../content.ts";
import { hasPages } from "../docs.ts";
import { FILE_KINDS, type FileKind } from "../links.ts";
import { shortRank, titlesOf } from "../rank-short.ts";
import { count, sizeText } from "../text.ts";
import { dayText } from "../time.ts";
import type { CoursePage, PageBlock, PageLesson, PagePerson } from "./course.ts";
import { longText, seenText, totalText } from "./course.ts";

/** 第幾次輪到的傳統職業。 */
const nth = (titles: readonly string[], turn: number): string => titles[turn % Math.max(1, titles.length)] ?? "";
/** 要輪播嗎：有人的傳統職業不只一個。 */
export const hasTurns = (list: readonly Who[]): boolean => list.some((w) => titlesOf(w.title).length > 1);
/**
 * 一筆教材的上台者：每位「姓名・獎銜・傳統職業」；夫妻一起上台合成一行「甲♥乙」。主持人前面加「主持」。
 * 獎銜寫簡稱、傳統職業照原文；傳統職業有好幾個時 turn 每秒加一，輪流出現。
 */
export function speakersOf(list: readonly Who[], people: ReadonlyMap<string, PagePerson>, turn = 0): string {
  const used = new Set<string>();
  const out: string[] = [];
  for (const w of list) {
    if (used.has(w.id)) continue;
    used.add(w.id);
    const mate = list.find((x) => x.id !== w.id && x.id === people.get(w.id)?.spouse && x.role === w.role && !used.has(x.id));
    if (mate) used.add(mate.id);
    const both = mate ? [w, mate] : [w];
    const ranks = [...new Set(both.map((x) => shortRank(x.rank)).filter(Boolean))].join("／");
    const title = nth([...new Set(both.flatMap((x) => titlesOf(x.title)))], turn);
    out.push(`${w.role === "host" ? "主持 " : ""}${[both.map((x) => x.name).join("♥"), ranks, title].filter(Boolean).join("・")}`);
  }
  return out.join("、");
}
/** 課程名稱下面那一排數字，一項一格，不可以從中間斷開（杜杜龍 2026-12-28）：「6 堂」「約 32 分鐘」「1,234 次觀看」「12 人訂閱」。 */
export const factsOf = ({ card, views, follow }: Pick<CoursePage, "card" | "views" | "follow">): string[] =>
  [card.lessons ? `${card.lessons} 堂` : "", totalText(card.minutes), views ? `${count(views)} 次觀看` : "", follow.n ? `${count(follow.n)} 人訂閱` : ""].filter(Boolean);
/** 「約 32 分鐘」切成字和數字；單數的是數字（畫粗一點）。 */
export const numbersIn = (text: string): string[] => text.split(/([\d.,]+)/);

export type Shown = PageBlock & { rows: PageLesson[] };
/** 照順序分成幾塊；整堂課的完整版影片自己一塊，排在最後。 */
export function blocksOf(page: CoursePage): Shown[] {
  const by = new Map(page.lessons.map((l) => [l.id, l]));
  const list = page.blocks.map((b): Shown => ({ ...b, rows: b.lessons.flatMap((id) => by.get(id) ?? []) }));
  const full = page.full.flatMap((id) => by.get(id) ?? []);
  return full.length ? [...list, { id: "full", no: null, title: "完整版", seconds: full.reduce((n, l) => n + l.seconds, 0), from: null, lessons: page.full, rows: full }] : list;
}
/** 區塊標題下面：「8 堂・約 3 小時・看完 2 堂」。 */
export function blockNote(b: Shown): string {
  const media = b.rows.filter((l) => l.media);
  const done = media.filter((l) => l.my?.done).length;
  return [`${b.rows.length} ${media.length ? "堂" : "份"}`, longText(b.seconds), done ? (done === media.length ? "都看完了" : `看完 ${done} 堂`) : ""].filter(Boolean).join("・");
}
/** 一開始要展開哪幾塊：不多就全部展開；多的話只展開「現在這一筆」在的那一塊（還有網址指定的）。 */
export function openAtFirst(blocks: readonly Shown[], now: string | null, asked: string | null): Set<string> {
  const total = blocks.reduce((n, b) => n + b.rows.length, 0);
  if (blocks.length <= 1 || total <= 12) return new Set(blocks.map((b) => b.id));
  const hit = blocks.filter((b) => b.rows.some((l) => l.id === now) || (asked !== null && (String(b.no) === asked || b.id === asked)));
  return new Set((hit.length ? hit : blocks.slice(0, 1)).map((b) => b.id));
}

/** 沒有影音的教材，看第一個檔案是什麼。 */
export const kindOf = (l: PageLesson): "play" | "sound" | "file" | "image" => (l.media === "audio" ? "sound" : l.media ? "play" : l.files[0]?.type === "image" ? "image" : "file");
export const typeLabel = (t: string): string => (FILE_KINDS as Record<string, { label: string }>)[t as FileKind]?.label ?? "檔案";
const MARKS: [key: keyof PageLesson["marks"], label: string][] = [["lead", "主講"], ["topic", "主題"], ["summary", "總結"], ["short", "短片"], ["full", "完整版"]];
/** 教材列的小字：「主題・看到 62%・111 分鐘」；只有檔案的寫是哪一種、多大。pct＝正在看的那一筆現在到第幾成。 */
export function noteOf(l: PageLesson, { pct = null, date = false }: { pct?: number | null; date?: boolean } = {}): string {
  const live = pct !== null && !l.my?.done && pct > (l.my?.pct ?? 0) ? { ...l, my: { pct, pos: null, done: false } } : l;
  const files = l.files.length ? (l.files.length === 1 ? [typeLabel(l.files[0]!.type), l.media ? "" : sizeText(l.files[0]!.size)].filter(Boolean).join("・") : `${l.files.length} 個檔案`) : "";
  return [...MARKS.filter(([k]) => l.marks[k]).map(([, label]) => label), date ? dayText(l.on) : "", l.media ? seenText(live) : "", files].filter(Boolean).join("・");
}

/** 課程頁的教材可以怎麼排。照順序時分區塊，其他排成一整串。 */
export const SORTS = { set: "照課程的順序", new: "日期新的在前", old: "日期舊的在前", rest: "還沒看完的在前", like: "最多讚的在前" } as const;
export type SortKey = keyof typeof SORTS;
/** 只看哪一種（以前課程頁上的那排眼睛）。 */
export const ONLY = { lead: "主講", topic: "主題", summary: "總結", short: "短片", file: "有檔案的" } as const;
export type OnlyKey = keyof typeof ONLY;
const isOnly = (l: PageLesson, k: OnlyKey): boolean => (k === "file" ? l.files.length > 0 : l.marks[k]);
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

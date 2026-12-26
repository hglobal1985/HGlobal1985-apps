/** 課程頁的清單要顯示的字。App 和伺服器先畫的第一個畫面用同一份，換手時才不會跳字（測試看 apps/app/tests/course-page.test.ts）。 */
import type { Who } from "../content.ts";
import { hasPages } from "../docs.ts";
import { FILE_KINDS, type FileKind } from "../links.ts";
import { dayText } from "../time.ts";
import type { CoursePage, PageBlock, PageLesson, PagePerson } from "./course.ts";
import { longText, seenText } from "./course.ts";

const line = (w: Who): string => [w.name, w.rank, w.title].filter(Boolean).join("・");
/** 一筆教材的上台者：每位「姓名・獎銜・職稱」；夫妻一起上台合成一行「甲♥乙」。主持人前面加「主持」。 */
export function speakersOf(list: readonly Who[], people: ReadonlyMap<string, PagePerson>): string {
  const used = new Set<string>();
  const out: string[] = [];
  for (const w of list) {
    if (used.has(w.id)) continue;
    used.add(w.id);
    const mate = list.find((x) => x.id !== w.id && x.id === people.get(w.id)?.spouse && x.role === w.role && !used.has(x.id));
    if (mate) used.add(mate.id);
    const note = !mate ? "" : [w.rank === mate.rank ? w.rank : [w.rank, mate.rank].filter(Boolean).join("／"), w.title === mate.title ? w.title : [w.title, mate.title].filter(Boolean).join("／")].filter(Boolean).join("・");
    out.push(`${w.role === "host" ? "主持 " : ""}${mate ? [`${w.name}♥${mate.name}`, note].filter(Boolean).join("・") : line(w)}`);
  }
  return out.join("、");
}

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
/** 教材列的小字：「主題・看到 62%・111 分鐘」；只有檔案的寫有什麼檔案。pct＝正在看的那一筆現在到第幾成。 */
export function noteOf(l: PageLesson, { pct = null, date = false }: { pct?: number | null; date?: boolean } = {}): string {
  const live = pct !== null && !l.my?.done && pct > (l.my?.pct ?? 0) ? { ...l, my: { pct, pos: null, done: false } } : l;
  const files = l.files.length ? (l.files.length === 1 ? typeLabel(l.files[0]!.type) : `${l.files.length} 個檔案`) : "";
  return [...MARKS.filter(([k]) => l.marks[k]).map(([, label]) => label), date ? dayText(l.on) : "", l.media ? seenText(live) : "", files].filter(Boolean).join("・");
}

/** 這一筆可以整理重點、出小測驗、問 AI：有整段逐字稿，或附了可以讀字的文件。 */
export const canCards = (l: Pick<PageLesson, "said" | "files">): boolean => l.said || l.files.some((f) => f.kind === "file" && hasPages(f.type));
/** 課程頁「AI」分頁暫時不能按的原因；undefined＝可以按。App 和伺服器先畫的版本共用。 */
export function aiOff(page: CoursePage, at: PageLesson | undefined): string | undefined {
  if (at && !at.gate.open) return "可以看這一筆的人，才能用 AI";
  return (at && canCards(at)) || page.lessons.some((l) => l.said) ? undefined : "還沒有逐字稿，AI 沒有內容可以讀";
}

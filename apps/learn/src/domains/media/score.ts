/** AI 挑封面的算分：哪幾格先淘汰、人站的位置、照比重加總、排名。都是純計算，不碰資料庫。 */
import { type CoverAiRules, type CoverMarks, COVER_KEEP, COVER_MARK_KEYS } from "../../shared.ts";
import { jsonIn } from "../ai/ask.ts";

/** 一格畫面和它的分數。 */
export type Frame = { sec: number; bytes: Uint8Array };
export type Marked = Frame & { /** 免費的初步分數 0～10：細節多不多、有沒有人。 */ first: number; person: number; marks?: CoverMarks; why?: string; score: number };

/** 在 lo～hi 之間平均抽 n 格，頭尾各跳過 edge %。 */
export function sampleTimes(lo: number, hi: number, n: number, edge: number): number[] {
  const skip = (Math.max(0, hi - lo) * edge) / 100;
  const [a, b] = [lo + skip, hi - skip];
  if (!(b > a)) return [Math.round((lo + hi) / 2)];
  return Array.from({ length: n }, (_, i) => Math.round((a + ((b - a) * (i + 0.5)) / n) * 1000) / 1000);
}
export type Found = { label?: string; score?: number; box?: { xmin: number; ymin: number; xmax: number; ymax: number } };
/** 找人的結果 → 0～10 分。沒有人 4 分：可能是字卡，留給 AI 判斷。 */
export function personMark(found: readonly Found[], size: { width: number; height: number } | null): number {
  if (!size?.width || !size.height) return 5;
  const area = (d: Found) => ((d.box!.xmax - d.box!.xmin) * (d.box!.ymax - d.box!.ymin)) / (size.width * size.height);
  const people = found.filter((d) => d.label === "person" && (d.score ?? 0) >= 0.6 && d.box).sort((a, b) => area(b) - area(a));
  const main = people[0];
  if (!main) return 4;
  const [a, box] = [area(main), main.box!];
  let n = 7;
  if (a >= 0.04 && a <= 0.6) n += 2;
  else if (a < 0.015) n -= 2;
  // 很大、貼著下緣、頭在畫面中間以下：前排觀眾的後腦勺。
  if (a > 0.35 && box.ymax >= size.height * 0.97 && box.ymin > size.height * 0.25) n -= 5;
  // 左右被切掉一大半。
  if ((box.xmin <= 2 || box.xmax >= size.width - 2) && a > 0.1 && box.xmax - box.xmin < size.width * 0.25) n -= 2;
  return Math.max(0, Math.min(10, n));
}
/** 檔案特別小的那幾格是全黑、純色、模糊、轉場：先拿掉，至少留三格。 */
export function dropBlank<T extends Frame>(list: readonly T[]): T[] {
  const sizes = list.map((f) => f.bytes.length).sort((a, b) => a - b);
  const middle = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const kept = list.filter((f) => f.bytes.length >= middle * 0.55);
  return kept.length >= Math.min(3, list.length) ? kept : [...list];
}
/** 畫面細節多（不模糊）加上有沒有人。 */
export const firstMark = (bytes: number, most: number, person: number): number => (most ? (bytes / most) * 5 : 0) + person / 2;

/** 照比重加起來 0～100；沒給 AI 看的最高 40 分，一定排在看過的後面。 */
export function totalOf(w: CoverAiRules["weights"], f: Pick<Marked, "first" | "person" | "marks">): number {
  if (!f.marks) return Math.round(Math.min(40, f.first * 4) * 10) / 10;
  const marks: CoverMarks = { ...f.marks, person: f.person };
  let [sum, all] = [0, 0];
  for (const k of COVER_MARK_KEYS) {
    if (marks[k] === undefined || !w[k]) continue;
    sum += marks[k] * w[k];
    all += w[k];
  }
  return all ? Math.round((sum / all) * 100) / 10 : 0;
}
/** 分數高的在前；相差不到一秒的是同一個鏡頭，只留一張。 */
export function best(list: readonly Marked[]): Marked[] {
  const out: Marked[] = [];
  for (const f of [...list].sort((a, b) => b.score - a.score || b.first - a.first)) if (!out.some((x) => Math.abs(x.sec - f.sec) < 1)) out.push(f);
  return out.slice(0, COVER_KEEP);
}

export const PROMPT = `You are choosing the best thumbnail frame for a lecture / talk / training video.
Rate THIS frame from 0 to 10 on each item:
- face: the main speaker's face is clearly visible, facing the camera, eyes open (0 if no face)
- expression: natural, pleasant expression (not blinking, not mid-word grimace)
- clear: sharp, well lit, not blurry, not dark, not a transition
- text: the frame is a title card or slide with large readable text (0 if no such text)
- noBlock: nothing blocks the subject (10 = clean; 0 = e.g. back of an audience member's head, hands or objects in the foreground)
- overall: how attractive it is as the video cover
The "reason" MUST be written in Traditional Chinese (繁體中文), never English.
Reply with JSON only, no other words:
{"face":n,"expression":n,"clear":n,"text":n,"noBlock":n,"overall":n,"reason":"一句繁體中文理由（15 字以內）"}`;
/** AI 的回答 → 分數和理由；看不懂回 null。 */
export function marksOf(text: string): { marks: CoverMarks; why: string } | null {
  const j = jsonIn(text) as Record<string, unknown> | null;
  if (!j || typeof j !== "object") return null;
  const marks: CoverMarks = {};
  for (const k of COVER_MARK_KEYS) {
    const n = typeof j[k] === "number" || (typeof j[k] === "string" && j[k].trim()) ? Number(j[k]) : NaN;
    if (k !== "person" && Number.isFinite(n)) marks[k] = Math.max(0, Math.min(10, n));
  }
  return Object.keys(marks).length ? { marks, why: typeof j.reason === "string" ? j.reason.trim().slice(0, 40) : "" } : null;
}

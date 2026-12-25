/**
 * 一批正在收進來的東西：貼上的網址、選的檔案、照片、錄音。一次最多同時處理四個，別的排隊；每一個自己有「讀取中、好了、失敗」。
 *   const box = useMemo(() => new IntakeBox(), []);
 *   box.paste(text); box.files(await pickFiles({ many: true }));
 *   box.items.use()
 */
import { errorText } from "@kit/data";
import { createStore } from "@kit/store";
import { flashText, type Picked } from "@kit/ui";
import { linksIn } from "@shared/links.ts";
import type { Probe } from "@shared/studio-api.ts";
import type { LessonDoc, MediaInfo } from "@shared/studio.ts";
import { lessonOf, readFile, readLink } from "./intake.ts";

export type Item = { key: string; name: string; state: "wait" | "busy" | "ok" | "bad"; /** 傳到哪裡（0～1）。 */ ratio: number; why?: string; got?: { probe: Probe; lesson: LessonDoc }; /** 照片、影片先給預覽。 */ pic?: string; on: boolean };
const LANES = 4;
export const MAX_ITEMS = 300;

export class IntakeBox {
  readonly items = createStore<readonly Item[]>([]);
  private jobs = new Map<string, (signal: AbortSignal, tick: (r: number) => void) => Promise<Probe>>();
  private stops = new Map<string, AbortController>();
  private done = new Map<string, () => void>();
  private n = 0;

  /** 一段文字裡的網址都收進來，回剩下不是網址的字。 */
  paste(text: string): string {
    const urls = linksIn(text);
    const had = new Set(this.items.get().map((x) => x.name));
    for (const u of urls) if (!had.has(u)) this.push(u, () => readLink(u));
    return urls.length ? "" : text;
  }
  files(list: readonly Picked[]): void {
    for (const p of list) this.push(p.name, (signal, onProgress) => readFile(p, { signal, onProgress }), /^image\//.test(p.type) ? p.uri : undefined, p.forget);
  }
  private push(name: string, run: (signal: AbortSignal, tick: (r: number) => void) => Promise<Probe>, pic?: string, forget?: () => void): void {
    if (this.items.get().length >= MAX_ITEMS) return flashText(`一次最多 ${MAX_ITEMS} 個，先加入這些再繼續`, "bad");
    const key = `i${++this.n}`;
    this.jobs.set(key, run);
    if (forget) this.done.set(key, forget);
    this.items.set((l) => [...l, { key, name, state: "wait", ratio: 0, pic, on: true }]);
    this.pump();
  }
  private put(key: string, patch: Partial<Item>): void {
    this.items.set((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  }
  private pump(): void {
    const list = this.items.get();
    const free = LANES - list.filter((x) => x.state === "busy").length;
    for (const x of list.filter((i) => i.state === "wait").slice(0, Math.max(0, free))) void this.run(x.key);
  }
  private async run(key: string): Promise<void> {
    const stop = new AbortController();
    this.stops.set(key, stop);
    this.put(key, { state: "busy", why: undefined, ratio: 0 });
    let last = 0;
    try {
      const probe = await this.jobs.get(key)!(stop.signal, (ratio) => {
        // 進度每 2% 才更新一次畫面，傳大檔案時清單不會一直重畫。
        if (ratio - last < 0.02 && ratio < 1) return;
        last = ratio;
        this.put(key, { ratio });
      });
      if (probe.list) this.put(key, { state: "bad", why: "這是一整份播放清單，請到「匯入」一次加進來" });
      else this.put(key, { state: "ok", ratio: 1, got: { probe, lesson: lessonOf(probe) } });
    } catch (e) {
      if (!stop.signal.aborted) this.put(key, { state: "bad", why: errorText(e) });
    } finally {
      this.stops.delete(key);
      this.pump();
    }
  }
  retry(key: string): void {
    this.put(key, { state: "wait" });
    this.pump();
  }
  flip(key: string): void {
    this.items.set((l) => l.map((x) => (x.key === key ? { ...x, on: !x.on } : x)));
  }
  remove(key: string): void {
    this.stops.get(key)?.abort();
    this.done.get(key)?.();
    this.items.set((l) => l.filter((x) => x.key !== key));
    this.pump();
  }
  /** 全部停掉、預覽圖放掉。 */
  clear(): void {
    for (const s of this.stops.values()) s.abort();
    for (const f of this.done.values()) f();
    this.items.set([]);
  }
  /** 打勾而且好了的，照收進來的先後。 */
  ready(): { lessons: LessonDoc[]; media: MediaInfo[] } {
    const list = this.items.get().filter((x) => x.on && x.got);
    return { lessons: list.map((x) => x.got!.lesson), media: list.flatMap((x) => (x.got!.probe.media ? [x.got!.probe.media] : [])) };
  }
}

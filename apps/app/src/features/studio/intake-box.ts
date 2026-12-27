/**
 * 一批正在收進來的東西：貼上的網址、選的檔案、照片、錄音。一次最多同時處理四個，別的排隊；每一個自己有「讀取中、好了、失敗」。
 *   const box = useMemo(() => new IntakeBox(), []);
 *   box.paste(text); box.files(await pickFiles({ many: true }));
 *   box.items.use()
 * 播放清單讀出來是一整份（plan），可以打開設定；雲端資料夾先當成一個連結，按一下才把裡面的檔案一個一個拿出來。
 */
import { api, errorText } from "@kit/data";
import { createStore } from "@kit/store";
import { flashText, type Picked } from "@kit/ui";
import type { DepotFile } from "@shared/depot.ts";
import { canLeave, type FoundList, listLink, outside } from "@shared/imports.ts";
import { linksIn } from "@shared/links.ts";
import type { Probe } from "@shared/studio-api.ts";
import type { LessonDoc } from "@shared/studio.ts";
import type { CloudFile } from "../files/google-drive-types.ts";
import { type ListPlan, type Load, planOf, reread } from "./imports/pour.ts";
import { depotProbe, lessonOf, readFile, readLink } from "./intake.ts";

type Got = { probe: Probe; lesson: LessonDoc };
export type Item = {
  key: string; name: string; state: "wait" | "busy" | "ok" | "bad"; /** 傳到哪裡（0～1）。 */ ratio: number; why?: string; /** 照片、影片先給預覽。 */ pic?: string; on: boolean;
  got?: Got; /** 一整份清單。 */ plan?: ListPlan; /** 是雲端資料夾：可以把裡面的檔案一個一個拿出來。 */ folder?: string; /** 是貼網址進來的。 */ link?: boolean;
};
type Run = (signal: AbortSignal, tick: (r: number) => void) => Promise<Got | ListPlan>;
const one = async (p: Promise<Probe>): Promise<Got> => {
  const probe = await p;
  return { probe, lesson: lessonOf(probe) };
};
const LANES = 4;
export const MAX_ITEMS = 300;

export class IntakeBox {
  readonly items = createStore<readonly Item[]>([]);
  /** 單支的 YouTube、乾淨世界影片要不要直接在網站上播（整份清單有自己的設定）。 */
  readonly inApp = createStore(true);
  private jobs = new Map<string, Run>();
  private stops = new Map<string, AbortController>();
  private done = new Map<string, () => void>();
  private n = 0;
  /** 要加進哪一張卡（空白＝還沒有卡）：播放清單會標出哪些已經有、哪些刪掉過。 */
  private course: string;
  constructor(course = "") {
    this.course = course;
  }

  /** 一段文字裡的網址都收進來，回剩下不是網址的字。 */
  paste(text: string): string {
    const urls = linksIn(text);
    const had = new Set(this.items.get().map((x) => x.name));
    for (const u of urls) {
      if (had.has(u)) continue;
      const whole = listLink(u);
      if (whole?.kind === "list") this.push(u, () => this.list(whole.url), { link: true });
      else this.push(u, () => one(readLink(u)), { folder: whole?.url, link: true });
    }
    return urls.length ? "" : text;
  }
  private list = async (url: string): Promise<ListPlan> => planOf(await api<FoundList>("POST", "/imports/read", { url, course: this.course }));
  /** 雲端資料夾：把裡面的檔案一個一個拿出來。 */
  unfold(key: string): void {
    const url = this.items.get().find((x) => x.key === key)?.folder;
    if (!url) return;
    this.jobs.set(key, () => this.list(url));
    this.put(key, { state: "wait", got: undefined });
    this.pump();
  }
  /** 決定好要加進哪一張卡了：整份清單重讀一次，才知道哪些那張卡已經有；選好的設定照舊。 */
  aim(course: string): void {
    if (course === this.course) return;
    this.course = course;
    for (const { key, plan } of this.items.get()) if (plan) this.again(key);
  }
  /** 一整份重讀一次，選好的設定照舊（換了要加進的卡、剛剛有資料夾讀不到）。 */
  again(key: string): void {
    const plan = this.items.get().find((x) => x.key === key)?.plan;
    if (!plan) return;
    this.jobs.set(key, async () => reread(plan, (await this.list(plan.found.url)).found));
    this.put(key, { state: "wait" });
    this.pump();
  }
  /** 改這一份清單的設定。 */
  tune(key: string, plan: ListPlan): void {
    this.put(key, { plan });
  }
  files(list: readonly Picked[]): void {
    for (const p of list) this.push(p.name, (signal, onProgress) => one(readFile(p, { signal, onProgress })), { pic: /^image\//.test(p.type) ? p.uri : undefined }, p.forget);
  }
  /** 從檔案庫挑的：只放一個連結，檔案還是那一份，換了新的這裡也跟著換。 */
  depot(f: DepotFile): void {
    this.push(f.name, () => one(Promise.resolve(depotProbe(f))), { pic: f.pic?.src });
  }
  /** 從自己的 Google 雲端硬碟挑的：先從 Google 拿下來，再傳到我們這邊。 */
  cloud(list: readonly CloudFile[]): void {
    for (const f of list)
      this.push(f.name, async (signal, tick) => {
        const p = await f.get({ signal, onProgress: (r) => tick(r / 2) });
        return one(readFile(p, { signal, onProgress: (r) => tick((1 + r) / 2) })).finally(p.forget);
      });
  }
  private push(name: string, run: Run, more: Partial<Item> = {}, forget?: () => void): void {
    if (this.items.get().length >= MAX_ITEMS) return flashText(`一次最多 ${MAX_ITEMS} 個，先加入這些再繼續`, "bad");
    const key = `i${++this.n}`;
    this.jobs.set(key, run);
    if (forget) this.done.set(key, forget);
    this.items.set((l) => [...l, { key, name, state: "wait", ratio: 0, on: true, ...more }]);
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
      const got = await this.jobs.get(key)!(stop.signal, (ratio) => {
        // 進度每 2% 才更新一次畫面，傳大檔案時清單不會一直重畫。
        if (ratio - last < 0.02 && ratio < 1) return;
        last = ratio;
        this.put(key, { ratio });
      });
      this.put(key, { state: "ok", ratio: 1, ...("found" in got ? { plan: got, folder: undefined } : { got }) });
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
  /** 把貼上的網址都清掉（選的檔案、錄音不動）；回一個「放回來」，設定好的也照舊。 */
  unpaste(): () => void {
    const gone = this.items.get().filter((x) => x.link);
    for (const { key } of gone) this.remove(key);
    return () => {
      this.items.set((l) => [...gone.map((x): Item => (x.state === "busy" ? { ...x, state: "wait" } : x)), ...l]);
      this.pump();
    };
  }
  /** 全部停掉、預覽圖放掉。 */
  clear(): void {
    for (const s of this.stops.values()) s.abort();
    for (const f of this.done.values()) f();
    this.items.set([]);
  }
  /** 打勾而且好了的，照收進來的先後。 */
  ready(): Load {
    const list = this.items.get().filter((x) => x.on);
    const got = list.flatMap((x) => (x.got ? [x.got] : []));
    const lists = list.flatMap((x) => (x.plan ? [x.plan] : []));
    const inApp = this.inApp.get();
    return { lessons: got.map((x) => (!inApp && canLeave(x.probe.media) ? outside(x.lesson, x.probe.media!) : x.lesson)), media: [...got.map((x) => x.probe.media), ...lists.flatMap((p) => p.found.items.map((i) => i.media))].filter((m) => !!m), lists };
  }
}

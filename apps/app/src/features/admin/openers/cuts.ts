/**
 * 正在放的這幾支：選好影片就自動做完——每支隨機截兩段不重疊的 50 秒（60 秒以內整支放）→ 剪好、上傳、放進大卡。
 *   const cuts = new Cuts({ kind: "series", id, room: 10 }, TOOLS);  void cuts.add(await pickFiles({ many: true, accept: "video/*" }));
 * 一段一段做，做完就把影片放掉再開下一支：同時開好幾支大檔案，手機會吃不消。
 */
import { errorText } from "@kit/data/errors.ts";
import { createStore } from "@kit/store/store.ts";
import type { Picked } from "@kit/ui";
import { nameWithoutExt } from "@shared/links.ts";
import { OPENER_HUSH, OPENER_SECONDS, type OpenerKind, type OpenerNew, openerEnd, openerQuiet, openerRandom, openerStarts, openerWhole } from "@shared/openers.ts";
import { clock } from "@shared/time.ts";
import type { OpenTape, Tape } from "./cutter-types.ts";

/** 要放進大卡的一段。long＝0：還沒看過這支影片多長，不知道要截幾段。 */
export type Cut = {
  key: string; /** 從哪個檔案截的。 */ file: string; name: string; title: string;
  long: number; start: number; /** 截兩段的第幾段。 */ part?: 1 | 2;
  /** 開頭已經定了（找過安靜的地方、他自己挑的），不要再移。 */ fixed?: boolean;
  /** wait 排隊中、open 正在讀、cut 正在剪、send 正在上傳、done 放好了、bad 沒有放成。 */
  state: "wait" | "open" | "cut" | "send" | "done" | "bad"; ratio: number; why?: string;
  /** 已經放進大卡的是哪一支：試播、換一段都靠它。 */ id?: string;
  /** 聲音放不進去，放的是沒有聲音的。 */ mute?: boolean;
};
type To = { kind: OpenerKind; id: string; /** 這張大卡還有幾格。 */ room: number; /** 換掉哪一支。 */ swap?: string };
/** 剪片、上傳、放進大卡（真的在 cut-tools.ts；測試時換成假的）。 */
export type Tools = {
  open: OpenTape; rand: () => number;
  send: (path: string, file: Blob, opt: { signal: AbortSignal; headers: Record<string, string>; onProgress: (r: number) => void }) => Promise<{ key: string }>;
  save: (b: OpenerNew, signal: AbortSignal) => Promise<{ id: string }>;
};

export class Cuts {
  readonly items = createStore<readonly Cut[]>([]);
  readonly busy = createStore(false);
  /** 大卡放不下、沒有放的檔案。 */
  readonly over = createStore<readonly string[]>([]);
  private files = new Map<string, Picked>();
  private halt: AbortController | null = null;
  private n = 0;
  private to: To;
  private tools: Tools;
  constructor(to: To, tools: Tools) {
    this.to = to;
    this.tools = tools;
  }
  private put = (key: string, patch: Partial<Cut>) => this.items.set((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  file = (x: Cut): Picked | undefined => this.files.get(x.file);
  /** 同一支影片的另一段從第幾秒開始。 */
  other = (x: Cut): number | undefined => this.items.get().find((k) => k.file === x.file && k.key !== x.key)?.start;

  /** 選好就開始，不用再按什麼；全部做完才回來。 */
  async add(list: readonly Picked[]): Promise<void> {
    const fresh = list.map((f, i): Cut => {
      const key = `c${++this.n}`;
      this.files.set(key, f);
      return { key, file: key, name: f.name, title: nameWithoutExt(f.name).slice(0, 60), long: 0, start: 0, state: "wait", ratio: 0, id: i ? undefined : this.to.swap };
    });
    this.items.set((l) => [...l, ...fresh]);
    await this.run();
  }
  /** 換一段：重新隨機一次，或用他自己挑的（at）。做好才換掉原本那一支。title＝這支現在的名稱（可能改過了）。 */
  async redo(x: Cut, { at, title }: { at?: number; title?: string } = {}): Promise<void> {
    const start = at ?? openerRandom(x.long, { now: x.start, other: this.other(x), rand: this.tools.rand });
    this.put(x.key, { state: "wait", ratio: 0, why: undefined, start, fixed: at !== undefined, title: title || x.title });
    await this.run();
  }
  /** 沒有放成的再試一次。 */
  async retry(x: Cut): Promise<void> {
    this.put(x.key, { state: "wait", ratio: 0, why: undefined });
    await this.run();
  }
  /** 還沒做完的有幾段。 */
  left = (): number => this.items.get().filter((x) => x.state !== "done" && x.state !== "bad").length;
  stop = (): void => this.halt?.abort();
  /** 關掉面板：停下來，選好的檔案都放掉。 */
  close(): void {
    this.stop();
    for (const f of this.files.values()) f.forget();
    this.files.clear();
    this.items.set([]);
  }

  private async run(): Promise<void> {
    if (this.halt) return;
    const { signal } = (this.halt = new AbortController());
    this.busy.set(true);
    while (!signal.aborted) {
      const waiting = this.items.get().filter((k) => k.state === "wait");
      // 先看完每一支多長：一共幾段、哪幾支放不下，一開始就講清楚。
      const x = waiting.find((k) => !k.long) ?? waiting[0];
      if (!x) break;
      try {
        await (x.long ? this.make(x, signal) : this.plan(x));
      } catch (e) {
        this.put(x.key, { state: "bad", why: (x.id ? "原本那一段還在。" : "") + (signal.aborted ? "停下來了" : errorText(e)) });
      }
    }
    this.halt = null;
    this.busy.set(false);
  }
  /** 看這支多長、決定截哪幾段；大卡已經滿了就不放。 */
  private async plan(x: Cut): Promise<void> {
    const room = this.to.room - this.items.get().filter((k) => k.long).length;
    if (room <= 0) {
      this.files.get(x.file)?.forget();
      this.files.delete(x.file);
      this.over.set((l) => [...l, x.name]);
      this.items.set((l) => l.filter((k) => k !== x && k.key !== x.key));
      return;
    }
    this.put(x.key, { state: "open" });
    const tape = await this.tools.open(this.files.get(x.file)!.file);
    tape.close();
    const starts = openerStarts(tape.long, room, this.tools.rand);
    const parts = starts.map((start, i): Cut => ({ ...x, key: i ? `${x.key}.${i + 1}` : x.key, id: i ? undefined : x.id, long: tape.long, start, state: "wait", part: starts.length > 1 ? ((i + 1) as 1 | 2) : undefined }));
    this.items.set((l) => l.flatMap((k) => (k.key === x.key ? parts : [k])));
  }
  private async make(x: Cut, signal: AbortSignal): Promise<void> {
    const { key } = x;
    this.put(key, { state: "open", ratio: 0 });
    const tape = await this.tools.open(this.files.get(x.file)!.file);
    let start = x.start;
    let piece;
    try {
      if (!x.fixed) start = await this.calm(tape, start);
      this.put(key, { state: "cut", start, fixed: true });
      // 剪片大約佔四分之三的時間，上傳佔四分之一。
      piece = await tape.cut(start, openerEnd(tape.long, start), { signal, onProgress: (r) => this.put(key, { ratio: r * 0.75 }) });
    } finally {
      tape.close();
    }
    this.put(key, { state: "send" });
    const q = `/admin/openers/file?kind=${this.to.kind}&target=${encodeURIComponent(this.to.id)}`;
    const send = (b: Blob, from: number, part: number) => this.tools.send(q, b, { signal, headers: { "content-type": b.type }, onProgress: (r) => this.put(key, { ratio: from + r * part }) });
    const file = await send(piece.file, 0.75, 0.22);
    const cover = await send(piece.cover, 0.97, 0.02);
    // 檔名後面這一段的寫法不可以改：短影音靠它認出同一支影片的兩段（openerVideo）。
    const source = `${x.name}（${openerWhole(x.long) ? "整支" : `從 ${clock(start)} 開始`}${piece.mute ? "，沒有聲音" : ""}）`;
    const got = await this.tools.save({ kind: this.to.kind, target: this.to.id, swap: x.id, title: x.title, file: file.key, cover: cover.key, seconds: piece.seconds, width: piece.width, height: piece.height, source }, signal);
    this.put(key, { state: "done", ratio: 1, id: got.id, mute: piece.mute });
  }
  /** 隨機到的位置前後幾秒裡，找一個安靜的地方開始，才不會從一句話中間開始。 */
  private async calm(tape: Tape, at: number): Promise<number> {
    if (openerWhole(tape.long)) return 0;
    const from = Math.max(0, at - OPENER_HUSH.near);
    // 讀不到聲音不影響放短片：照原本隨機到的位置。
    const loud = await tape.loud(from, Math.min(tape.long, at + OPENER_HUSH.near)).catch(() => null);
    return loud ? Math.min(tape.long - OPENER_SECONDS, openerQuiet(at, from, loud)) : at;
  }
}

/**
 * 正在剪的這幾支：選好檔案 → 自動挑中間一段 → 可以拖、可以隨機換 → 按「發布」一支一支剪好、上傳、放進大卡。
 *   const cuts = new Cuts({ kind: "series", id });  await cuts.add(await pickFiles({ many: true, accept: "video/*" }));
 */
import { api, errorText, upload } from "@kit/data";
import { createStore } from "@kit/store";
import type { Picked } from "@kit/ui";
import { nameWithoutExt } from "@shared/links.ts";
import { type OpenerKind, type OpenerNew, openerEnd, openerMiddle, openerRandom } from "@shared/openers.ts";
import { clock } from "@shared/time.ts";
import { again } from "../../files/send.ts";
import { openTape, type Piece, type Tape } from "./cutter";

export type Cut = {
  key: string; name: string; size: number; title: string; /** 原本的檔案，拿來預覽。 */ uri: string;
  long: number; start: number; pics: readonly (string | null)[];
  state: "open" | "ready" | "work" | "done" | "bad"; ratio: number; why?: string;
};
/** 長條上放幾張小圖。 */
export const PICS = 8;
type Undo = { id: string; label: string };
export type Hush = (name: string) => Promise<boolean>;

export class Cuts {
  readonly items = createStore<readonly Cut[]>([]);
  readonly now = createStore("");
  private tapes = new Map<string, Tape>();
  private files = new Map<string, Picked>();
  private halt: AbortController | null = null;
  private n = 0;
  private to: { kind: OpenerKind; id: string; swap?: string };
  constructor(to: { kind: OpenerKind; id: string; swap?: string }) {
    this.to = to;
  }
  private put = (key: string, patch: Partial<Cut>) => this.items.set((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  private one = (key: string): Cut | undefined => this.items.get().find((x) => x.key === key);

  async add(list: readonly Picked[]): Promise<void> {
    const fresh = list.map((f): [Cut, Picked] => [{ key: `c${++this.n}`, name: f.name, size: f.size, title: nameWithoutExt(f.name).slice(0, 60), uri: f.uri, long: 0, start: 0, pics: [], state: "open", ratio: 0 }, f]);
    for (const [x, f] of fresh) this.files.set(x.key, f);
    this.items.set((l) => [...l, ...fresh.map(([x]) => x)]);
    if (!this.one(this.now.get()) && fresh[0]) this.now.set(fresh[0][0].key);
    // 一支一支打開：同時開好幾支大檔案，手機會吃不消。
    for (const [x, f] of fresh) await this.open(x.key, f);
  }
  private async open(key: string, f: Picked): Promise<void> {
    try {
      const tape = await openTape(f.file);
      if (!this.one(key)) return tape.close();
      this.tapes.set(key, tape);
      this.put(key, { state: "ready", long: tape.long, start: openerMiddle(tape.long), pics: Array<null>(PICS).fill(null) });
      await tape.frames(Array.from({ length: PICS }, (_, i) => ((i + 0.5) / PICS) * tape.long), 160, (i, uri) => this.put(key, { pics: (this.one(key)?.pics ?? []).map((p, n) => (n === i ? uri : p)) }));
    } catch (e) {
      // 小圖抓不到不影響剪片。
      if (!this.tapes.has(key)) this.put(key, { state: "bad", why: errorText(e) });
    }
  }
  pick = (key: string): void => this.now.set(key);
  move(key: string, start: number): void {
    const x = this.one(key);
    if (x?.state === "ready") this.put(key, { start: Math.min(Math.max(0, Math.round(start * 10) / 10), Math.max(0, x.long - (openerEnd(x.long, 0) || 0))) });
  }
  random(key: string): void {
    const x = this.one(key);
    if (x) this.move(key, openerRandom(x.long, x.start));
  }
  name = (key: string, title: string): void => this.put(key, { title });
  remove(key: string): void {
    this.tapes.get(key)?.close();
    this.files.get(key)?.forget();
    this.one(key)?.pics.forEach((p) => p && URL.revokeObjectURL(p));
    this.tapes.delete(key);
    this.files.delete(key);
    const list = this.items.get();
    const at = list.findIndex((x) => x.key === key);
    this.items.set(list.filter((x) => x.key !== key));
    if (this.now.get() === key) this.now.set((list[at + 1] ?? list[at - 1])?.key ?? "");
  }
  /** 全部收起來（關掉面板）。 */
  close(): void {
    this.stop();
    for (const x of this.items.get()) this.remove(x.key);
  }
  stop = (): void => this.halt?.abort();
  busy = (): boolean => !!this.halt;

  /** 一支一支剪好、傳上去。hush＝聲音放不進去時問要不要放沒聲音的。回放好幾支、最後一支的復原。 */
  async publish(hush: Hush): Promise<{ done: number; undo: Undo | null }> {
    if (this.halt) return { done: 0, undo: null };
    const { signal } = (this.halt = new AbortController());
    let done = 0;
    let undo: Undo | null = null;
    for (const { key } of this.items.get().filter((x) => x.state === "ready")) {
      if (signal.aborted) break;
      this.now.set(key);
      this.put(key, { state: "work", ratio: 0, why: undefined });
      try {
        const got = await this.send(key, hush, signal);
        if (!got) this.put(key, { state: "ready" });
        else {
          done += 1;
          undo = got;
          this.put(key, { state: "done", ratio: 1 });
        }
      } catch (e) {
        this.put(key, { state: "ready", why: signal.aborted ? undefined : errorText(e) });
      }
    }
    this.halt = null;
    return { done, undo };
  }
  private async send(key: string, hush: Hush, signal: AbortSignal): Promise<Undo | null> {
    const x = this.one(key)!;
    const tick = (ratio: number) => this.put(key, { ratio });
    // 剪片大約佔四分之三的時間，上傳佔四分之一。
    const piece: Piece = await this.tapes.get(key)!.cut(x.start, openerEnd(x.long, x.start), { signal, onProgress: (r) => tick(r * 0.75) });
    if (piece.mute && !(await hush(x.name))) return null;
    const q = `kind=${this.to.kind}&target=${encodeURIComponent(this.to.id)}`;
    const send = (b: Blob, from: number, part: number) =>
      again(() => upload<{ key: string }>(`/admin/openers/file?${q}`, b, { signal, headers: { "content-type": b.type }, onProgress: (r) => tick(from + r * part) }), signal);
    const file = await send(piece.file, 0.75, 0.22);
    const cover = await send(piece.cover, 0.97, 0.02);
    const body: OpenerNew = { kind: this.to.kind, target: this.to.id, swap: this.to.swap, title: x.title, file: file.key, cover: cover.key, seconds: piece.seconds, width: piece.width, height: piece.height, source: `${x.name}（從 ${clock(x.start)} 開始）` };
    return (await api<{ undo: Undo }>("POST", "/admin/openers", body, { signal })).undo;
  }
}

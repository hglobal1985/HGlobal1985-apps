/** 自己主機的影片和聲音（av.web.ts）：換下一支時不可以又播出上一支。用假的影音元件，照 iPhone 的規矩走。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "@/features/play/player/types.ts";

/** 假的影音元件：放了網址，下一輪才讀到檔頭、可以播；換網址會先停下來、丟掉還沒送出的通知（和瀏覽器一樣）。 */
class Media extends EventTarget {
  style: Record<string, string> = {};
  paused = true;
  ended = false;
  muted = false;
  preload = "";
  playbackRate = 1;
  currentTime = 0;
  duration = 100;
  readyState = 0;
  seeking = false;
  error = null;
  seekable = { length: 0 };
  buffered = { length: 0 };
  /** 真的播出來過的網址（後面加「靜音」）。 */
  heard: string[] = [];
  #src = "";
  #round = 0;
  get src(): string {
    return this.#src;
  }
  set src(url: string) {
    Object.assign(this, { paused: true, ended: false, currentTime: 0, readyState: 0 });
    this.#src = url;
    this.#round++;
    this.#later("loadedmetadata", () => (this.readyState = 1));
    this.#later("canplay", () => (this.readyState = 4));
  }
  #later(name: string, before?: () => unknown): void {
    const mine = this.#round;
    setTimeout(() => {
      if (mine !== this.#round) return;
      before?.();
      this.dispatchEvent(new Event(name));
    }, 1);
  }
  play(): Promise<void> {
    this.paused = false;
    const url = this.#src;
    if (this.readyState > 2) this.#later("playing");
    else if (url) setTimeout(() => !this.paused && url === this.#src && this.dispatchEvent(new Event("playing")), 5);
    setTimeout(() => !this.paused && this.#src && this.heard.push(this.#src + (this.muted ? "（靜音）" : "")), 6);
    return Promise.resolve();
  }
  pause(): void {
    if (!this.paused) this.#later("pause");
    this.paused = true;
  }
  load(): void {}
  setAttribute(): void {}
  removeAttribute(): void {
    this.#src = "";
    this.#round++;
  }
  getAttribute(): string | null {
    return this.#src || null;
  }
  canPlayType = () => "maybe";
}

const made: Media[] = [];
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** 問串流要多久（iPhone 上大約 0.1～0.3 秒）。 */
const NET_MS = 40;
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1", userActivation: { isActive: true } } });
Object.assign(globalThis, {
  document: Object.assign(new EventTarget(), { hidden: false, createElement: () => made[made.push(new Media()) - 1] }),
  fetch: async (url: string) => (await wait(NET_MS), { ok: true, text: async () => `#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio-med",DEFAULT=YES,URI="${url.split("/").pop()}.sound.m3u8"` }),
});
const { av } = await import("@/features/play/player/av.web.ts");

function stage() {
  made.length = 0;
  const said: string[] = [];
  const out: Report = { phase: (p) => said.push(p), time: (s) => said.push(`第 ${Math.round(s)} 秒`), long() {}, buffered() {}, shape() {}, live() {}, slow() {}, held: (m) => said.push(m ? "先靜音" : "要再點一下"), bad: () => said.push("壞了") };
  const e = av({ append() {} } as unknown as HTMLElement, out);
  return { e, said, v: made[0]!, a: made[1]! };
}
const mux = (id: string) => ({ source: { type: "hls" as const, url: `https://stream.mux.com/${id}`, zero: 0 }, start: 0, end: null, from: 0, rate: 1, sound: null });

test("換下一支：網址還在問的時候，上一支不可以又播出聲音，秒數也不可以算到新的這一支", async () => {
  const { e, said, a } = stage();
  e.load(mux("one"), true);
  await wait(NET_MS + 30);
  assert.deepEqual([said.at(-1), a.heard.some((x) => x.includes("one"))], ["playing", true]);
  // 播完了，自動接下一支
  Object.assign(a, { ended: true, paused: true, currentTime: 90 });
  a.dispatchEvent(new Event("ended"));
  a.heard.length = said.length = 0;
  e.load(mux("two"), true);
  a.dispatchEvent(new Event("timeupdate"));
  await wait(NET_MS / 2);
  assert.deepEqual([a.heard, said], [[], []]);
  await wait(NET_MS + 30);
  assert.equal(said.at(-1), "playing");
  assert.ok(a.heard.length > 0 && a.heard.every((x) => x.includes("two") && !x.includes("靜音")), a.heard.join());
});
test("先看過 YouTube（聲音檔已經靜音接好），再看自己主機的影片：要有聲音", async () => {
  const { e, a } = stage();
  e.wake!();
  e.prime!("/f/yt.m4a");
  await wait(20);
  assert.ok(a.paused);
  a.heard.length = 0;
  e.load(mux("three"), true);
  await wait(NET_MS + 30);
  assert.ok(a.heard.length > 0 && a.heard.every((x) => x.includes("three") && !x.includes("靜音")), a.heard.join());
});
test("只是先準備好、還沒按：叫它播一下就停，不可以自己播起來", async () => {
  const { e, said, a } = stage();
  e.load(mux("four"), false);
  await wait(NET_MS + 30);
  e.wake!();
  await wait(20);
  assert.deepEqual([a.paused, said.includes("playing"), said.at(-1)], [true, false, "ready"]);
  e.play();
  await wait(20);
  assert.deepEqual([a.paused, said.at(-1)], [false, "playing"]);
});
test("播影片的時候先下載聲音檔附近的幾秒：不夠才動，不出聲；真的要播的時候不打擾", async () => {
  const { e, a } = stage();
  e.near!(50);
  assert.equal(a.currentTime, 0, "還沒接好就不動");
  e.prime!("/f/small.m4a");
  await wait(20);
  a.heard.length = 0;
  e.near!(50);
  assert.deepEqual([a.currentTime, a.paused, a.heard.length], [50, true, 0]);
  Object.assign(a, { buffered: { length: 1, start: () => 50, end: () => 65 } });
  e.near!(54);
  assert.equal(a.currentTime, 50, "往後還有十秒，不用再下載");
  e.near!(56);
  assert.equal(a.currentTime, 56);
  e.load({ source: { type: "file", url: "/f/small.m4a", sound: true }, start: 0, end: null, from: 57, rate: 1, sound: null }, true);
  await wait(20);
  assert.deepEqual([a.paused, a.currentTime, a.muted], [false, 57, false]);
  e.near!(90);
  assert.equal(a.currentTime, 57);
});

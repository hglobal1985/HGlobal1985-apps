/**
 * YouTube 在蘋果的瀏覽器上「一直轉瓢蟲、就是不播」：短影音、課程、頻道預覽共用這一份。
 *
 * 2026-12-26 在 iPhone 模擬器一支一支量出來的原因（安卓、Windows 沒有）：叫它播，它說好，資料也來了，畫面卻停在「等資料」，
 * 十支有七支這樣。再叫它播一次、跳到別的秒數、整個播放器重來都沒有用；「停一下、馬上再播」就會動（24 支全部都動了）。
 * 所以不等看門狗、也不等使用者點：資料來了還沒動，就自己按這兩下。
 */

/** 蘋果的瀏覽器核心：iPhone、iPad 上的每一種瀏覽器（平板會說自己是 Mac，用有沒有觸控分辨），加上 Mac 的 Safari。 */
export const appleWeb = (ua: string, touch: number): boolean => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (touch > 1 || (/Version\/[\d.]+.*Safari/.test(ua) && !/Chrom/.test(ua))));

/**
 * 催過以後多久再看一次；同一支最多催幾次，前後大約 11 秒。
 * 不可以太快再催：真的 iPad 量了 104 支，催一次以後 0.15～0.5 秒會動；0.4 秒就再催的話，快要動的又被停掉重來，
 * 要多等 0.3～1 秒（催三、四次的那 7 支都是這樣來的）。
 */
export const againIn = (times: number): number => Math.min(1500, 750 + times * 150);
export const POKES = 8;

/**
 * 這個狀態等幾毫秒還沒動就催；0＝不用催。狀態是 YouTube 的代碼：-1 還沒開始、0 播完、1 在播、2 停著、3 等資料、5 放好了。
 * loaded＝以前就載好、停在那裡等著的：叫它播，它自己 0.2～0.35 秒就會動，太早催反而要重來。
 */
export function pokeIn(state: number, moved: boolean, loaded = false): number {
  if (state === 1 || state === 0) return 0;
  if (state === 3) return moved ? 2500 : loaded ? 600 : 120; // 播到一半等資料多半是網路慢，不要急
  if (state === -1) return 2500; // 還在抓影片的資料，通常 0.3～2.5 秒；催了不會比較快
  return state === 2 ? (loaded ? 600 : 400) : 700;
}

export type Poker = {
  /** ms 毫秒以後還沒動就催；0＝不用了。 */
  in(ms: number): void;
  /** 換了一支、從頭來：次數重算。 */
  fresh(): void;
  /** 剛剛那一下「停」是我們自己按的，不是瀏覽器不准、也不是使用者按的。 */
  mine(): boolean;
};
/** done＝已經在動了，或現在不需要它動；send＝送指令給 YouTube。 */
export function poker(on: boolean, done: () => boolean, send: (func: "pauseVideo" | "playVideo") => void): Poker {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let times = 0;
  let at = -1e9;
  const p: Poker = {
    in(ms) {
      clearTimeout(timer);
      if (!on || !ms) return;
      timer = setTimeout(() => {
        if (times >= POKES || done()) return;
        times++;
        at = performance.now();
        send("pauseVideo");
        send("playVideo");
        p.in(againIn(times));
      }, ms);
    },
    fresh() {
      clearTimeout(timer);
      times = 0;
    },
    mine: () => performance.now() - at < 300,
  };
  return p;
}

/** 只有一個外框、沒有別的程式在管的（頻道的預覽、選片段的畫面）：聽它的回報，不動就催，動了就不再管它。回傳的函式＝不用管了。 */
export function wakeFrame(f: HTMLIFrameElement): () => void {
  if (!appleWeb(navigator.userAgent, navigator.maxTouchPoints)) return () => undefined;
  let state = -9;
  let heard = false;
  const say = (x: object) => f.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: "widget", ...x }), "*");
  const p = poker(true, () => state === 1, (func) => say({ event: "command", func, args: [] }));
  const hello = setInterval(() => (heard ? clearInterval(hello) : say({ event: "listening" })), 200);
  const stop = () => {
    clearInterval(hello);
    p.in(0);
    removeEventListener("message", hear);
  };
  const hear = (e: MessageEvent) => {
    if (e.source !== f.contentWindow || typeof e.data !== "string") return;
    heard = true;
    let m: { event?: string; info?: { playerState?: number } | number | null };
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    const s = m.event === "onStateChange" ? Number(m.info) : typeof m.info === "object" ? m.info?.playerState : undefined;
    if (s === undefined || s === state) return;
    state = s;
    if (s === 1) return stop();
    p.in(pokeIn(s, false));
  };
  addEventListener("message", hear);
  return stop;
}

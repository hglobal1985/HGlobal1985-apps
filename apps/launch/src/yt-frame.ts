import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "./d1.ts";

/**
 * YouTube 影片任一秒的畫面（杜杜龍 2026-12-08：手機、電腦都能把 YouTube 教材指定秒數的畫面存成固定封面）。
 * 瀏覽器（手機）不能直接截 YouTube 播放框，所以改由 Cloudflare 的伺服器端瀏覽器（Browser Rendering，綁定 BROWSER）
 * 打開 YouTube 嵌入播放器 → 跳到指定秒數暫停 → 把影片畫面畫到 canvas → 回傳 JPEG（只有影片本身，沒有標題、按鈕、字幕）。
 * 一次約 5～10 秒；免費方案每天 10 分鐘、付費方案每月 10 小時內不另收費。
 */
/**
 * opts.wide：存成 16:9 的封面（影片固定縮圖用，杜杜龍 2026-12-10）：直式影片（短片）放在正中間、兩側用同一格畫面放大模糊填滿，不留黑邊；
 * 手動「從影片選畫面」不用（要原始畫面給使用者裁切）。
 * opts.signal：同一張同時開了好幾個瀏覽器搶抓時（core/reel-frames.ts），別人先抓到就中止、立刻關掉瀏覽器，不浪費時數。
 * 指定秒數超過影片長度（例如不到 20 秒的短片自動抓「第 20 秒」）：改抓影片正中間。
 */
export async function youtubeFrame(env: Env, videoId: string, second: number, shared?: { browser?: Awaited<ReturnType<typeof puppeteer.launch>> }, opts: { wide?: boolean; signal?: AbortSignal } = {}): Promise<Uint8Array<ArrayBuffer>> {
  if (!env.BROWSER) throw Error("伺服器沒有開啟影片擷取功能（BROWSER）");
  // shared：一次擷取好幾張時共用同一個瀏覽器（影片固定縮圖的排程，lesson-frames.ts），由呼叫的人負責關閉。
  const browser = shared?.browser ?? (await puppeteer.launch(env.BROWSER as never));
  if (shared && !shared.browser) shared.browser = browser;
  // 每張都用全新的獨立環境（不共用 YouTube 的記錄）：2026-12-10 實測同一個瀏覽器接著抓同一支影片的下一個時間點會卡住。
  const ctx = shared ? await browser.createBrowserContext() : null;
  const stop = () => void browser.close().catch(() => undefined);
  if (!shared) opts.signal?.addEventListener("abort", stop, { once: true });
  try {
    if (opts.signal?.aborted) throw Error("已由另一個瀏覽器抓到");
    const page = ctx ? await ctx.newPage() : await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    // YouTube 要知道是從哪個網站嵌入（沒有會顯示錯誤 153）
    await page.setExtraHTTPHeaders({ Referer: "https://learn.hglobal1985.com/" });
    // 用 YouTube「觀看頁」帶開始秒數（2026-12-10 實測：直播回放這類長影片在嵌入播放器裡從中間開始或跳轉都會卡住、一直讀不到畫面，觀看頁 2～5 秒就載入且畫質較高）。
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(second)}s`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
    const data = (await page.evaluate(async (want: number, wide: boolean) => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      let v: HTMLVideoElement | null = null;
      for (let i = 0; i < 150 && !(v = document.querySelector("video")); i++) await wait(100);
      if (!v) return "error:找不到影片播放器（影片可能不允許嵌入或已下架）";
      v.muted = true;
      if (v.paused) void v.play().catch(() => undefined);
      for (let i = 0; i < 200 && v.readyState < 2; i++) await wait(100);
      if (v.readyState < 2) return "error:影片載入太久，請再試一次";
      v.pause();
      const video = v;
      const t = Number.isFinite(video.duration) && video.duration > 0 && want >= video.duration - 0.5 ? video.duration / 2 : want;
      if (Math.abs(video.currentTime - t) > 0.05) {
        video.currentTime = t;
        await new Promise((r) => {
          video.onseeked = r;
          setTimeout(r, 8000);
        });
      }
      for (let i = 0; i < 80 && video.readyState < 2; i++) await wait(100);
      await wait(200);
      if (!video.videoWidth) return "error:取得畫面失敗，請再試一次";
      const c = document.createElement("canvas");
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (wide && vh > vw) {
        // 直式影片 → 16:9：背景＝同一格放大填滿＋模糊、變暗一點；正中間放完整的直式畫面。
        c.height = Math.min(1080, vh);
        c.width = Math.round((c.height * 16) / 9);
        const g = c.getContext("2d")!;
        const cover = Math.max(c.width / vw, c.height / vh);
        g.filter = "blur(28px) brightness(0.8)";
        g.drawImage(video, (c.width - vw * cover) / 2, (c.height - vh * cover) / 2, vw * cover, vh * cover);
        g.filter = "none";
        const fit = c.height / vh;
        g.drawImage(video, (c.width - vw * fit) / 2, 0, vw * fit, c.height);
      } else {
        c.width = vw;
        c.height = vh;
        c.getContext("2d")!.drawImage(video, 0, 0);
      }
      return c.toDataURL("image/jpeg", 0.92);
    }, second, !!opts.wide)) as string;
    if (data.startsWith("error:")) throw Error(data.slice(6));
    const bin = atob(data.slice(data.indexOf(",") + 1));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } finally {
    if (ctx) await ctx.close().catch(() => undefined);
    else await browser.close().catch(() => undefined);
  }
}

/**
 * AI 挑封面用（杜杜龍 2026-12-21，core/cover-pick.ts）：同一支 YouTube 影片一次抓好幾格（只開一次網頁，在同一個播放器裡依序跳到每個時間點）。
 * 時間點在網頁裡算：區間 lo～hi（hi 沒有＝影片長度；超過影片長度也以影片長度為準），頭尾各跳過 edgePct%，平均分成 n 格、取每格中間。
 * 某一格跳不過去（直播回放偶爾卡住）就略過那一格；回傳抓到的（最寬 960，16:9 直式補邊和固定封面一樣）。
 */
export async function youtubeFrames(env: Env, videoId: string, o: { lo: number; hi: number | null; n: number; edgePct: number }, shared?: { browser?: Awaited<ReturnType<typeof puppeteer.launch>> }): Promise<{ sec: number; bytes: Uint8Array<ArrayBuffer> }[]> {
  if (!env.BROWSER) throw Error("伺服器沒有開啟影片擷取功能（BROWSER）");
  const browser = shared?.browser ?? (await puppeteer.launch(env.BROWSER as never));
  if (shared && !shared.browser) shared.browser = browser;
  const ctx = shared ? await browser.createBrowserContext() : null;
  const page = ctx ? await ctx.newPage() : await browser.newPage();
  try {
    await page.setViewport({ width: 1280, height: 720 });
    await page.setExtraHTTPHeaders({ Referer: "https://learn.hglobal1985.com/" });
    const first = Math.max(0, Math.floor(o.lo));
    await page.goto(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${first}s`, { waitUntil: "domcontentloaded", timeout: 20_000 });
    const out = (await page.evaluate(
      async (lo: number, hi: number, n: number, edgePct: number) => {
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        let v: HTMLVideoElement | null = null;
        for (let i = 0; i < 150 && !(v = document.querySelector("video")); i++) await wait(100);
        if (!v) return "error:找不到影片播放器（影片可能不允許嵌入或已下架）";
        v.muted = true;
        if (v.paused) void v.play().catch(() => undefined);
        for (let i = 0; i < 200 && v.readyState < 2; i++) await wait(100);
        if (v.readyState < 2) return "error:影片載入太久";
        v.pause();
        const video = v;
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const end = dur ? Math.min(hi > lo ? hi : dur, dur) : hi > lo ? hi : lo + 300;
        const span = Math.max(0, end - lo);
        const a = lo + (span * edgePct) / 100;
        const b = end - (span * edgePct) / 100;
        const frames: { sec: number; data: string }[] = [];
        for (let i = 0; i < n; i++) {
          const t = b > a ? a + ((b - a) * (i + 0.5)) / n : (lo + end) / 2;
          if (Math.abs(video.currentTime - t) > 0.05) {
            video.currentTime = t;
            const ok = await new Promise<boolean>((r) => {
              video.onseeked = () => r(true);
              setTimeout(() => r(false), 8000);
            });
            if (!ok) continue;
          }
          for (let k = 0; k < 50 && video.readyState < 2; k++) await wait(100);
          if (video.readyState < 2 || !video.videoWidth) continue;
          await wait(150);
          const c = document.createElement("canvas");
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const g = c.getContext("2d")!;
          if (vh > vw) {
            c.height = Math.min(540, vh);
            c.width = Math.round((c.height * 16) / 9);
            const cover = Math.max(c.width / vw, c.height / vh);
            g.filter = "blur(28px) brightness(0.8)";
            g.drawImage(video, (c.width - vw * cover) / 2, (c.height - vh * cover) / 2, vw * cover, vh * cover);
            g.filter = "none";
            const fit = c.height / vh;
            g.drawImage(video, (c.width - vw * fit) / 2, 0, vw * fit, c.height);
          } else {
            const sc = Math.min(1, 960 / vw);
            c.width = Math.round(vw * sc);
            c.height = Math.round(vh * sc);
            g.drawImage(video, 0, 0, c.width, c.height);
          }
          frames.push({ sec: Math.round(video.currentTime * 1000) / 1000, data: c.toDataURL("image/jpeg", 0.88) });
        }
        return frames;
      },
      o.lo,
      o.hi ?? 0,
      o.n,
      o.edgePct,
    )) as string | { sec: number; data: string }[];
    if (typeof out === "string") throw Error(out.slice(6));
    return out.map((f) => {
      const bin = atob(f.data.slice(f.data.indexOf(",") + 1));
      const bytes = new Uint8Array(new ArrayBuffer(bin.length));
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { sec: f.sec, bytes };
    });
  } finally {
    if (ctx) await ctx.close().catch(() => undefined);
    else await browser.close().catch(() => undefined);
  }
}

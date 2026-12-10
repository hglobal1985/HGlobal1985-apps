import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "./d1.ts";

/**
 * YouTube 影片任一秒的畫面（杜杜龍 2026-12-08：手機、電腦都能把 YouTube 教材指定秒數的畫面存成固定封面）。
 * 瀏覽器（手機）不能直接截 YouTube 播放框，所以改由 Cloudflare 的伺服器端瀏覽器（Browser Rendering，綁定 BROWSER）
 * 打開 YouTube 嵌入播放器 → 跳到指定秒數暫停 → 把影片畫面畫到 canvas → 回傳 JPEG（只有影片本身，沒有標題、按鈕、字幕）。
 * 一次約 5～10 秒；免費方案每天 10 分鐘、付費方案每月 10 小時內不另收費。
 */
export async function youtubeFrame(env: Env, videoId: string, second: number, shared?: { browser?: Awaited<ReturnType<typeof puppeteer.launch>> }): Promise<Uint8Array<ArrayBuffer>> {
  if (!env.BROWSER) throw Error("伺服器沒有開啟影片擷取功能（BROWSER）");
  // shared：一次擷取好幾張時共用同一個瀏覽器（影片固定縮圖的排程，lesson-frames.ts），由呼叫的人負責關閉。
  const browser = shared?.browser ?? (await puppeteer.launch(env.BROWSER as never));
  if (shared && !shared.browser) shared.browser = browser;
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1280, height: 720 });
    // YouTube 要知道是從哪個網站嵌入（沒有會顯示錯誤 153）
    await page.setExtraHTTPHeaders({ Referer: "https://learn.hglobal1985.com/" });
    const url = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?start=${Math.floor(second)}&autoplay=1&mute=1&controls=0&playsinline=1&rel=0&cc_load_policy=0&iv_load_policy=3`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
    const data = (await page.evaluate(async (t: number) => {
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
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      c.getContext("2d")!.drawImage(video, 0, 0);
      return c.toDataURL("image/jpeg", 0.92);
    }, second)) as string;
    if (data.startsWith("error:")) throw Error(data.slice(6));
    const bin = atob(data.slice(data.indexOf(",") + 1));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } finally {
    if (shared) await page.close().catch(() => undefined);
    else await browser.close().catch(() => undefined);
  }
}

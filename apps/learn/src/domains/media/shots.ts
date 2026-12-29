/**
 * 雲端瀏覽器拍的照片：YouTube 某一秒的畫面、網頁的預覽圖、文件的第一頁。
 * YouTube：手機的瀏覽器截不到，所以由 Cloudflare 的伺服器端瀏覽器打開觀看頁、
 * 跳到那一秒、把畫面畫下來（只有影片本身，沒有標題和按鈕）。一次約 5～10 秒，每月有免費時數，所以每支都有次數上限；
 * 免費時數快用完就不開了（丟 NoBrowser，不算失敗），除非杜杜龍在「雲端花費」打開。
 */
import puppeteer from "@cloudflare/puppeteer";
import type { Base } from "../../kernel/base.ts";
import { spendStop } from "../../kernel/spend.ts";
import { SITES } from "../../shared.ts";

export type Shot = { sec: number; bytes: Uint8Array<ArrayBuffer> };
/** at＝要哪一秒（exact＝人指定的：影片沒有那麼長就算失敗，不可以拿別的畫面充數）；spread＝在 lo～hi 之間平均抓 n 格（hi 空白＝到影片結尾），頭尾各跳過 edge %。 */
export type Plan = { at: number; exact?: boolean } | { lo: number; hi: number | null; n: number; edge: number };
export type Browser = Awaited<ReturnType<typeof puppeteer.launch>>;
/** 雲端瀏覽器現在不能用：不是這一支的問題，留著以後再做。 */
export class NoBrowser extends Error {}
/** 一次抓很多支時共用一個瀏覽器；用完一定要 close()。 */
export class Shooter {
  private browser: Browser | null = null;
  private readonly b: Base;
  constructor(b: Base) {
    this.b = b;
  }
  /** 開瀏覽器只有這一個地方。 */
  private async open(what: string): Promise<Browser> {
    if (this.browser) return this.browser;
    if (!this.b.env.BROWSER) throw new NoBrowser(`伺服器沒有開啟${what}的功能`);
    const stop = await spendStop(this.b, "browser");
    if (stop) throw new NoBrowser(stop);
    return (this.browser = await puppeteer.launch(this.b.env.BROWSER as never));
  }
  async youtube(video: string, plan: Plan): Promise<Shot[]> {
    // 每一支用全新的環境：同一個環境接著抓同一支影片的下一秒會卡住。
    const room = await (await this.open("影片擷取")).createBrowserContext();
    try {
      const page = await room.newPage();
      await page.setViewport({ width: 1280, height: 720 });
      await page.setExtraHTTPHeaders({ Referer: `${SITES.learn}/` }); // 沒寫來源網站，YouTube 會顯示錯誤 153
      const from = Math.max(0, Math.floor("at" in plan ? plan.at : plan.lo));
      await page.goto(`https://www.youtube.com/watch?v=${encodeURIComponent(video)}&t=${from}s`, { waitUntil: "domcontentloaded", timeout: 20_000 });
      const out = (await page.evaluate(inPage, "at" in plan ? { lo: plan.at, hi: 0, n: 0, edge: 0, exact: plan.exact } : { ...plan, hi: plan.hi ?? 0 })) as string | { sec: number; data: string }[];
      if (typeof out === "string") throw new Error(out);
      return out.map((f) => ({ sec: f.sec, bytes: Uint8Array.from(atob(f.data.slice(f.data.indexOf(",") + 1)), (c) => c.charCodeAt(0)) }));
    } finally {
      await room.close().catch(() => undefined);
    }
  }
  /** 公開網頁打開後的第一個畫面（JPEG）：連結沒有自己的預覽圖時用。不登入。 */
  async page(url: string): Promise<ArrayBuffer> {
    const page = await (await this.open("網頁擷取")).newPage();
    try {
      await page.setViewport({ width: 1200, height: 675 });
      // 有些網站一直有東西在載入，等不到安靜下來：時間到了就拍現在的樣子。
      await page.goto(url, { waitUntil: "networkidle2", timeout: 25_000 }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 1500));
      const pic = (await page.screenshot({ type: "jpeg", quality: 80 })) as unknown as Uint8Array;
      return pic.slice().buffer as ArrayBuffer;
    } finally {
      await page.close().catch(() => undefined);
    }
  }
  /** 檔案的第一頁（JPEG）和總頁數（不知道是 0）。url＝站內 /office/cover 那一頁（previews/page.ts）；wide＝簡報是橫的。 */
  async firstPage(url: string, wide: boolean): Promise<{ pic: ArrayBuffer; pages: number }> {
    // 瀏覽器開不起來（免費時數用完、同時開太多）：不是這份檔案的問題。
    const browser = await this.open("畫封面").catch((e: unknown): never => {
      throw new NoBrowser(e instanceof Error ? e.message : String(e));
    });
    const page = await browser.newPage();
    try {
      // 簡報照原本的大小；Word、PDF 是直的，窄一點、放大 1.5 倍比較清楚。
      await page.setViewport(wide ? { width: 1400, height: 900 } : { width: 860, height: 1200, deviceScaleFactor: 1.5 });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
      const out = (await page.evaluate(firstReady)) as { state: string; pages?: number; message?: string };
      const el = out.state === "done" ? await page.$("#first") : null;
      if (!el) throw new Error(out.message || "畫不出第一頁");
      const pic = (await el.screenshot({ type: "jpeg", quality: 90 })) as unknown as Uint8Array;
      return { pic: pic.slice().buffer as ArrayBuffer, pages: out.pages ?? 0 };
    } finally {
      await page.close().catch(() => undefined);
    }
  }
  async close(): Promise<void> {
    await this.browser?.close().catch(() => undefined);
    this.browser = null;
  }
}

/** 在「檔案封面」那一頁裡面跑的（規矩和下面那一支一樣）：最多等 45 秒。 */
export async function firstReady(): Promise<{ state: string; pages?: number; message?: string }> {
  const w = window as unknown as { __first?: { state: string; pages?: number; message?: string } };
  for (let i = 0; i < 450; i++) {
    if (w.__first?.state === "done" || w.__first?.state === "error") return w.__first;
    await new Promise((r) => setTimeout(r, 100));
  }
  return { state: "error", message: "畫太久（超過 45 秒）" };
}

/** 在 YouTube 那一頁裡面跑的：不可以用外面的變數，裡面也不可以幫函式取名字（打包時會多叫一個外面的小工具，瀏覽器裡沒有）。n＝0：只要 lo 那一秒；直式影片放中間、兩邊用同一格模糊填滿。 */
export async function inPage(o: { lo: number; hi: number; n: number; edge: number; exact?: boolean | undefined }): Promise<string | { sec: number; data: string }[]> {
  let v: HTMLVideoElement | null = null;
  for (let i = 0; i < 150 && !(v = document.querySelector("video")); i++) await new Promise((r) => setTimeout(r, 100));
  if (!v) return "找不到播放器（影片可能下架，或不允許在別的網站播放）";
  const video = v;
  video.muted = true;
  if (video.paused) void video.play().catch(() => undefined);
  for (let i = 0; i < 200 && video.readyState < 2; i++) await new Promise((r) => setTimeout(r, 100));
  if (video.readyState < 2) return "影片載入太久";
  // 前面在播廣告：畫面和長度都是廣告的，等它播完，不然會存到廣告的畫面。
  for (let i = 0; i < 300 && document.querySelector(".ad-showing"); i++) await new Promise((r) => setTimeout(r, 100));
  if (document.querySelector(".ad-showing")) return "前面的廣告太長，等一下再抓";
  video.pause();
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  const times: number[] = [];
  if (o.exact && dur && o.lo > dur) return "影片沒有這麼長";
  if (!o.n) times.push(dur && o.lo >= dur - 0.5 ? (o.exact ? Math.max(0, dur - 0.5) : dur / 2) : o.lo);
  else {
    const end = dur ? Math.min(o.hi > o.lo ? o.hi : dur, dur) : o.hi > o.lo ? o.hi : o.lo + 300;
    const skip = (Math.max(0, end - o.lo) * o.edge) / 100;
    for (let i = 0; i < o.n; i++) times.push(o.lo + skip + ((end - o.lo - 2 * skip) * (i + 0.5)) / o.n);
  }
  const maxW = o.n ? 960 : 1920;
  const out: { sec: number; data: string }[] = [];
  for (const t of times) {
    if (Math.abs(video.currentTime - t) > 0.05) {
      video.currentTime = t;
      const ok = await new Promise<boolean>((r) => {
        video.onseeked = () => r(true);
        setTimeout(() => r(false), 8000);
      });
      // 沒有真的跳到那一秒：畫面還是別的地方的。好幾格的略過這一格；只要一格的算失敗、等一下再抓，不可以存錯的（杜杜龍 2026-12-29）。
      if (!ok || Math.abs(video.currentTime - t) > 1.5) {
        if (o.n) continue;
        return "跳不到那一秒";
      }
    }
    for (let i = 0; i < 80 && video.readyState < 2; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 200));
    const [w, h] = [video.videoWidth, video.videoHeight];
    if (!w) continue;
    const c = document.createElement("canvas");
    const g = c.getContext("2d")!;
    if (h > w) {
      c.height = Math.min((maxW * 9) / 16, h);
      c.width = Math.round((c.height * 16) / 9);
      const fill = Math.max(c.width / w, c.height / h);
      g.filter = "blur(28px) brightness(0.8)";
      g.drawImage(video, (c.width - w * fill) / 2, (c.height - h * fill) / 2, w * fill, h * fill);
      g.filter = "none";
      const fit = c.height / h;
      g.drawImage(video, (c.width - w * fit) / 2, 0, w * fit, c.height);
    } else {
      const k = Math.min(1, maxW / w);
      c.width = Math.round(w * k);
      c.height = Math.round(h * k);
      g.drawImage(video, 0, 0, c.width, c.height);
    }
    out.push({ sec: Math.round(video.currentTime * 1000) / 1000, data: c.toDataURL("image/jpeg", 0.9) });
  }
  return out.length ? out : "取得畫面失敗";
}

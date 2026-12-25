/** 串流播放程式 hls.js：用到才下載，網址由伺服器寫在網頁裡（window.__HG.hls）。 */
export type HlsLike = {
  loadSource(u: string): void;
  attachMedia(v: HTMLMediaElement): void;
  destroy(): void;
  startLoad(at?: number): void;
  recoverMediaError(): void;
  on(e: string, f: (e: string, d: { fatal?: boolean; type?: string; response?: { code?: number } }) => void): void;
};
type Maker = { new (o: object): HlsLike; isSupported(): boolean };
type Page = { __HG?: { hls?: string }; Hls?: Maker };

let js: Promise<Maker | null> | null = null;
export function loadHls(): Promise<Maker | null> {
  return (js ??= new Promise((done) => {
    const page = window as unknown as Page;
    if (page.Hls) return done(page.Hls);
    if (!page.__HG?.hls) return done(null);
    const s = document.createElement("script");
    s.src = page.__HG.hls;
    s.onload = () => done(page.Hls ?? null);
    s.onerror = () => ((js = null), done(null)); // 沒下載到：下次再試
    document.head.append(s);
  }));
}
/** 用在不會自己播串流的瀏覽器。跟著畫面大小選畫質，卡住會自己往前推一點（YouTube 以外的影片都經過這裡）。 */
export const HLS_OPTIONS = { startLevel: 0, capLevelToPlayerSize: true, maxBufferLength: 30, backBufferLength: 30, maxBufferHole: 0.5, highBufferWatchdogPeriod: 1, nudgeMaxRetry: 6 };

/**
 * 串流裡「只有聲音」的那一條：主播放器只播它，切到別的 App、鎖定畫面才不會被手機停掉。
 * 先挑中等音質，再挑預設的，再挑第一條；沒有就回 null（整份直接給影片播）。
 */
export function soundIn(manifest: string, base: string): string | null {
  const list = manifest.split(/\r?\n/).filter((l) => l.startsWith("#EXT-X-MEDIA:") && l.includes("TYPE=AUDIO") && l.includes('URI="'));
  const best = list.find((l) => /GROUP-ID="[^"]*med[^"]*"/.test(l)) ?? list.find((l) => l.includes("DEFAULT=YES")) ?? list[0];
  const uri = best && /URI="([^"]+)"/.exec(best)?.[1];
  return uri ? new URL(uri, base).href : null;
}

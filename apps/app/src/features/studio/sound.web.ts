/** 聲音檔有多長（秒）：讓瀏覽器自己讀；讀不出來回 0。 */
export function soundSeconds(uri: string): Promise<number> {
  return new Promise((ok) => {
    const a = new Audio();
    const end = (n: number) => {
      a.removeAttribute("src");
      ok(Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
    };
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      if (a.duration !== Infinity) return end(a.duration);
      // 手機錄的音常常沒寫長度：跳到最後面，瀏覽器就會算出來。
      a.ontimeupdate = () => end(a.duration);
      a.currentTime = 1e7;
    };
    a.onerror = () => end(0);
    setTimeout(() => end(0), 15_000);
    a.src = uri;
  });
}

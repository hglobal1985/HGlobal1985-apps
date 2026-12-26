/**
 * 別的雲端帳號的 App：接不到內部連線，改走會員中心的對外窗口（公開網路＋自己的鑰匙）。
 * 做出來的連線用法和內部連線一樣，兩個都給同一個：
 *   const hg = outside({ url: "會員中心網址", key: env.HGLOBAL_KEY });
 *   idClient(hg, { app: "代號" })、rosterClient(hg, { app: "代號", wait: 4000 })   ← 經過公開網路比較慢，等久一點
 * 鑰匙只能放在伺服器。拿得到的比內部連線少：只有用過這款 App 的人、只有登記過的欄位。
 */
import type { Binding } from "./types.ts";

export function outside(o: { url: string; key: string; /** 測試用。 */ fetch?: typeof fetch }): Binding {
  const base = o.url.replace(/\/+$/, "");
  return {
    async fetch(input, init) {
      const to = /^https:\/\/(id|roster)\/(.+)$/.exec(input);
      if (!to) throw new Error("這個連線只能叫會員中心");
      const headers = new Headers(init?.headers);
      headers.set("x-hg-key", o.key);
      headers.set("content-type", "application/json");
      return (o.fetch ?? fetch)(`${base}/out/${to[1]}/${to[2]}`, { ...init, headers });
    },
  };
}

/**
 * 停機時收下來的通知（src/kernel/hold.ts），開放後照原樣再送一次；處理成功的才從檔案桶拿掉。
 * 用法：node --no-warnings scripts/replay.mjs（重跑沒有關係，網站自己會認出送過的）。
 */
import { fileURLToPath } from "node:url";
import { bucket } from "./cloud.mjs";
import { target } from "./target.mjs";

export async function replay(t, log = console.log) {
  const b = bucket(t.bucket);
  const list = (await b.list("closed-hooks/")).sort((x, y) => (x.key < y.key ? -1 : 1));
  let left = 0;
  for (const o of list) {
    const k = JSON.parse(await b.text(o.key));
    const res = await fetch(new URL(k.path, t.url), { method: "POST", headers: k.headers, body: k.body, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (res?.ok) await b.remove(o.key);
    else left++;
  }
  log(`停機時收到 ${list.length} 則通知，處理好 ${list.length - left} 則${left ? `，還有 ${left} 則沒有處理好（留著，可以再跑一次）` : ""}`);
  return left;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await replay(await target());

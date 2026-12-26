/**
 * 停機時收下來的通知（src/kernel/hold.ts），開放後照原樣再送一次；處理成功的才從檔案桶拿掉。
 * 用法：node --no-warnings scripts/replay.mjs（重跑沒有關係，網站自己會認出送過的）。
 *
 * 剛換版的那幾秒，有的機房還是停機的那一版：它會回「收到」，其實是又收成一份新的。
 * 所以先等到真的開了才送；送完再看一次檔案桶，還有就再送。
 */
import { fileURLToPath } from "node:url";
import { bucket } from "./cloud.mjs";
import { target } from "./target.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** 連續三次都不是停機的那一版才算開了（舊網站沒有寫 closed，也算開著）；等一分鐘還沒有就照樣往下，沒處理好的會留著。 */
async function opened(t, pause) {
  for (let i = 0, good = 0; i < 20 && good < 3; i++) {
    if (i) await wait(pause);
    const v = await fetch(new URL("/api/v2/version", t.url), { signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? r.json() : null), () => null);
    good = v && !v.closed ? good + 1 : 0;
  }
}
export async function replay(t, log = console.log, { pause = 3000 } = {}) {
  const b = bucket(t.bucket);
  const waiting = async () => (await b.list("closed-hooks/")).sort((x, y) => (x.key < y.key ? -1 : 1));
  let list = await waiting();
  if (list.length) await opened(t, pause);
  let done = 0;
  for (let round = 0; list.length && round < 3; round++) {
    if (round) await wait(pause);
    for (const o of list) {
      const k = JSON.parse(await b.text(o.key));
      const res = await fetch(new URL(k.path, t.url), { method: "POST", headers: k.headers, body: k.body, signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (!res?.ok) continue;
      await b.remove(o.key);
      done++;
    }
    list = await waiting();
  }
  log(`停機時收到的通知，補送了 ${done} 次${list.length ? `，還有 ${list.length} 則沒有處理好（留著，可以再跑一次）` : "，全部處理好了"}`);
  return list.length;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await replay(await target());

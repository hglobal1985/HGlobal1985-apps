/**
 * 微信影片放在杜杜龍家裡的 NAS 上，停電、斷網就播不出來（杜杜龍 2027-01-02）：
 * 前台不可以出現任何錯誤訊息，安靜換到播得出來的那一支；他是往回滑的，就繼續往回。
 * 一支播不出來，後面的微信影片也先拿掉。NAS 其實好好的話，伺服器給的下一批裡還會有。
 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import { now } from "./env.ts";
import type { Feeds } from "./feeds.ts";
import type { Dog } from "./player/watch.ts";

/** 他點分享連結指定要看的，多等幾倍。 */
const PIN = 3;
/** 一分鐘內才壞過一支、後來也沒有一支播得出來：不用再等那麼久。 */
const AGAIN_MS = 900;
/** 播到一半停住，等這麼久。 */
const STUCK_MS = 8000;
const KEEP_MS = 60_000;

export const isFilm = (r: Reel | null): r is Reel => r?.target.kind === "file";
/** 這一支現在要不要放棄（純計算，測得到）。since＝換到這一支的時間、last＝上一次有微信影片播不出來的時間，0＝沒有、wait＝換過去幾毫秒資料一點都沒來就不等了。 */
export function giveUp(d: Pick<Dog, "heard" | "moved" | "waiting" | "denied">, t: { now: number; since: number; last: number; pin: boolean; wait: number }): boolean {
  if (d.denied) return false; // 手機不准自己播，不是影片的問題
  if (d.moved) return !!d.waiting && t.now - d.waiting > STUCK_MS;
  if (d.heard) return false; // 資料來了：交給看門狗
  return t.now - t.since > (t.pin ? t.wait * PIN : t.last && t.now - t.last < KEEP_MS ? Math.min(AGAIN_MS, t.wait) : t.wait);
}

export type Films = { /** 這一支播不出來了。是微信影片就接手，回 true。 */ dead(r: Reel | null): boolean };
export function films(o: {
  fd: Feeds;
  at(): number;
  reel(): Reel | null;
  dog(): Dog;
  step(d: -1 | 1, ms: number): void;
  /** 手指在畫面上、留言開著、自己按了暫停…：先不要動。 */
  busy(): boolean;
  /** 他指定要看的那一支。 */
  asked(): boolean;
}): Films {
  const gone = new Map<string, number>();
  let [was, id, since, last] = [0, "", 0, 0];
  let way: -1 | 1 = 1;
  const dead = (r: Reel | null): boolean => {
    if (!isFilm(r)) return false;
    gone.set(r.id, (last = now()));
    o.fd.cutAll(isFilm);
    return true;
  };
  setInterval(() => {
    const [t, i, r] = [now(), o.at(), o.reel()];
    if (i !== was) [way, was] = [i < was ? -1 : 1, i];
    if (r?.id !== id) [id, since] = [r?.id ?? "", t];
    if (!isFilm(r)) return;
    if (document.hidden || !navigator.onLine || o.busy()) return void (since = t);
    const d = o.dog();
    if (t - (gone.get(r.id) ?? -KEEP_MS) >= KEEP_MS) {
      if (d.moved && !d.waiting) return void (last = 0);
      if (!giveUp(d, { now: t, since, last, pin: o.asked(), wait: o.fd.wait() * 1000 })) return;
      dead(r);
    }
    const to = o.fd.items[i + way] ? way : (-way as -1 | 1);
    if (o.fd.items[i + to]) o.step(to, 200);
    else o.fd.near(i);
  }, 250);
  return { dead };
}

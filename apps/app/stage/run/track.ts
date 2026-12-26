/**
 * 行為紀錄：出現過、幾秒開始播、看了幾秒、看完一輪、又看一輪、等不到就滑走或壞掉。
 * 先放在記憶體，每 10 秒或離開頁面時一次送出；App 接手後也會收到同一份。
 */
import type { Reel, StageEvent } from "../../../../packages/shared/src/stage.ts";
import { now } from "./env.ts";

type Kind = StageEvent["kind"];
export type Track = {
  /** 換到這一支（null＝四格、訪客頁，不記）。 */
  to(r: Reel | null): void;
  /** 第一支等太久，換別支先播：等的時間照算，不算他滑走。 */
  trade(r: Reel | null): void;
  /** 真的開始動了；回傳等了幾毫秒（已經記過就回 0）。 */
  started(): number;
  /** 還在往前播。回傳 true＝剛好滿 3 秒，算一次觀看。 */
  tick(): boolean;
  stop(): void;
  lap(): void;
  note(r: Reel, kind: Kind, sec?: number, ms?: number): void;
  /** 等了多久還沒動（毫秒）。 */
  waited(): number;
};

/** 等超過幾秒還沒動就滑走，算「沒等到」。 */
const WAIT_SEC = 3;

/** page＝整頁剛打開（伺服器先畫的）：第一支從按下連結那一刻算起，不是從程式開始跑算起。 */
export function track(send: (e: StageEvent[], closing: boolean) => void, page = false): Track {
  const q: StageEvent[] = [];
  let r: Reel | null = null;
  let at = 0;
  let seen = 0;
  let last = 0;
  let laps = 0;
  let begun = false;
  let viewed = false;
  /** 剛打開的第一支：幾秒開始播要另外算（它最慢，也最重要）。 */
  let opening = true;
  let broken = false;
  let timer = 0;
  const flush = (closing = false) => {
    clearTimeout(timer);
    timer = 0;
    if (q.length) send(q.splice(0), closing);
  };
  const push = (reel: Reel, kind: Kind, sec = 0, ms?: number) => {
    q.push({ reel: reel.id, target: reel.target, kind, sec: Math.round(sec * 10) / 10, ...(ms === undefined ? {} : { ms: Math.round(ms) }), ...(opening && (kind === "start" || kind === "fail") ? { first: true } : {}), at: Date.now() });
    if (kind === "fail") broken = true;
    if (q.length >= 60) flush();
    else timer ||= window.setTimeout(flush, 10_000);
  };
  const close = () => {
    if (!r) return;
    const stay = (now() - at) / 1000;
    if (stay >= 1) push(r, "show", stay);
    if (seen > 0.5) push(r, "leave", seen);
    if (!begun && !broken && stay > WAIT_SEC) push(r, "fail", stay);
    opening = false;
    r = null;
  };
  addEventListener("pagehide", () => {
    const keep = r;
    close();
    flush(true);
    if (keep) t.to(keep);
  });
  document.addEventListener("visibilitychange", () => document.hidden && flush(true));

  const t: Track = {
    to(next) {
      if (r?.id === next?.id) return;
      close();
      r = next;
      at = page && opening ? 0 : now();
      seen = last = laps = 0;
      begun = viewed = broken = false;
    },
    trade: (next) => void (r = next),
    started() {
      if (!r || begun) return 0;
      begun = true;
      const ms = now() - at;
      push(r, "start", 0, ms);
      return ms;
    },
    tick() {
      const n = now();
      if (last && n - last < 1500) seen += (n - last) / 1000;
      last = n;
      if (viewed || seen < 3 || !r) return false;
      viewed = true;
      push(r, "view", seen);
      return true;
    },
    stop: () => void (last = 0),
    lap() {
      if (r) push(r, laps++ ? "again" : "full", seen);
    },
    note: (reel, kind, sec, ms) => push(reel, kind, sec, ms),
    waited: () => now() - at,
  };
  return t;
}

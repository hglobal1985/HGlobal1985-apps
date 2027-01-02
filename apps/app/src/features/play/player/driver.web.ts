/**
 * 換影片時決定用哪一個播放程式：YouTube 或自己的。兩個都只建一次，換過去時另一個停住、藏在下面。
 * YouTube 在手機一縮小（切到別的 App、關螢幕）就停：有存聲音檔的，縮小的那一刻從同一秒改播聲音檔，回來再換回畫面
 * （docs/old-rules/line-locker.md「縮小畫面時改播聲音檔」；電腦的瀏覽器縮小也會繼續播，不用換）。
 * iPad、iPhone 縮小以後才開始播的一律被靜音（2027-01-02 模擬器量到）：看影片的時候就由聲音檔出聲、YouTube 靜音（pair.ts），縮小時它本來就在播。
 */
import { video } from "@kit/theme/tokens.ts";
import { av } from "./av.web.ts";
import type { Driver } from "./driver.ts";
import { appleWeb } from "@shared/watch/yt-poke.ts";
import { STILL_MS, guess } from "./pair.ts";
import { type Engine, type Report, type Start, isYt } from "./types.ts";
import { youtube } from "./yt.web.ts";

type Kind = "yt" | "av";
const APPLE = appleWeb(navigator.userAgent, navigator.maxTouchPoints) && navigator.maxTouchPoints > 1;
const PHONE = APPLE || matchMedia("(pointer: coarse)").matches;
/** 聲音檔連續幾次一開聲音就被手機停掉，這一支就不再試，聲音還給 YouTube。 */
const GIVE_UP = 3;
/** YouTube 自己停下來以後幾毫秒內縮小的，還算在播：安卓縮小時，它常常比「畫面看不到了」的通知更早停。 */
const JUST_MS = 3000;
/** 播影片的時候，隔多久看一次聲音檔附近的那幾秒下載好了沒。 */
const NEAR_MS = 3000;
/** 手機開了「省流量」：不先下載。 */
const SAVING = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
/** 沒有聲音檔的：縮小以後各補送一次「播放」，手機不一定准。 */
const NUDGE_MS = [600, 1500, 3000];

export function makeDriver(out: Report): Driver {
  /** 影片的家：React 畫好外框以後放進去，之後不再搬動（YouTube 一搬就重新載入）。 */
  const home = document.createElement("div");
  home.style.cssText = `position:absolute;inset:0;overflow:hidden;background:${video.black}`;
  const made: Partial<Record<Kind, { box: HTMLElement; e: Engine }>> = {};
  let now: Kind | null = null;
  /** 現在這一支；播到第幾秒、有沒有在播；YouTube 的框裡放的是哪一支。 */
  let o: Start | null = null;
  let at = 0;
  let going = false;
  let framed: Start | null = null;
  /** 正在用聲音檔代替 YouTube。 */
  let instead = false;
  /** 使用者自己按了暫停；YouTube 上一次自己停下來的時間。 */
  let asked = false;
  let stopped = 0;
  let looked = 0;
  /** 聲音檔正在替 YouTube 出聲；被手機停掉幾次；使用者按了靜音；YouTube 上一次往前走的時間。 */
  let pair = false;
  let cut = 0;
  let silent = false;
  let ticked = 0;
  /** YouTube 被手機擋成靜音，由聲音檔補上：真的補不上才跟使用者說。 */
  let hushed = false;
  /** 剛叫 YouTube 跳到這一秒：它晚到的舊秒數不算。 */
  let aim = { sec: 0, till: 0 };
  const real = guess();
  /** 停下聲音檔；back＝聲音還給 YouTube。 */
  const apart = (back: boolean) => {
    pair = false;
    real.reset();
    made.av?.e.apart?.();
    if (back) made.yt?.e.quiet?.(false);
  };
  const lost = () => {
    apart(true);
    if (hushed) out.held((silent = true));
    hushed = false;
  };
  /** YouTube 每往前走一次：聲音檔跟上去，對上了才由它出聲。 */
  const follow = (sec: number) => {
    if (!o?.sound || asked || document.hidden || cut >= GIVE_UP || (silent && !pair)) return;
    if (Date.now() < aim.till && Math.abs(sec - aim.sec) > 3) return;
    ticked = Math.max(ticked, Date.now());
    const s = get("av").along!(real.at(sec, performance.now(), o.rate), o.rate, silent, pair);
    if (s === "cut" && ++cut >= GIVE_UP) return lost();
    if (s === "bad") {
      apart(true);
      o = { ...o, sound: o.spare ?? null, spare: null }; // 壓小的播不出來：換原本的那一份
      if (o.sound) get("av").prime!(o.sound, true);
      else lost();
    } else if (s === "on" && !pair) {
      pair = true;
      get("yt").quiet!(true);
    }
  };
  const heard: Report = {
    ...out,
    time(sec) {
      const went = sec !== at;
      out.time((at = sec));
      if (APPLE && now === "yt") return void (went && follow(sec));
      // 只有壓小的才先下載（一小時大約 14 MB）：縮小的那一刻不用等網路。
      if (now !== "yt" || !PHONE || SAVING || !o?.spare || document.hidden || Date.now() - looked < NEAR_MS) return;
      looked = Date.now();
      made.av?.e.near?.(sec);
    },
    bad(b) {
      if (!instead || now !== "av" || !o?.spare) return out.bad(b);
      o = { ...o, sound: o.spare, spare: null }; // 壓小的播不出來：換原本的那一份接著播
      get("av").load(file(o), true);
    },
    phase(p) {
      going = p === "playing" || p === "waiting";
      if (now === "yt" && PHONE && o?.sound) {
        if (p === "playing" && !document.hidden) get("av").prime?.(o.sound, APPLE);
        if (p === "paused" && !asked) {
          stopped = Date.now();
          if (document.hidden && hide()) return;
        }
      }
      if (p === "ended" && now === "yt" && APPLE) apart(false);
      out.phase(p);
    },
    held(muted) {
      if (APPLE && muted && now === "yt" && o?.sound && cut < GIVE_UP) return void (hushed = true);
      silent = muted;
      out.held(muted);
    },
  };
  const get = (k: Kind): Engine => {
    if (!made[k]) {
      const box = document.createElement("div");
      box.style.cssText = "position:absolute;inset:0";
      home.append(box);
      // 只聽正在用的那一個。
      const mine = Object.fromEntries(Object.entries(heard).map(([name, fn]) => [name, (...v: never[]) => (now === k ? (fn as (...v: never[]) => void)(...v) : undefined)])) as Report;
      made[k] = { box, e: (k === "yt" ? youtube : av)(box, mine) };
    }
    return made[k]!.e;
  };
  const cur = () => (now ? made[now]?.e : undefined);
  /** 換成這一個，另一個藏在下面。看得到的不寫「visible」：外框整個藏起來時，它才會跟著藏。 */
  const face = (k: Kind): Engine => {
    now = k;
    const e = get(k);
    for (const [name, m] of Object.entries(made)) m.box.style.visibility = name === k ? "" : "hidden";
    return e;
  };
  /** 換過去。先換 now 再叫舊的停：它停下來的回報才不會被當成使用者按了暫停。 */
  const put = (k: Kind, s: Start, play: boolean) => {
    const old = now;
    const e = face(k);
    if (old && old !== k) {
      made[old]?.e[instead ? "pause" : "stop"]();
      out.slow(false); // 舊的那一個說的話已經不聽了
    }
    if (k === "yt") framed = o;
    e.load(s, play);
  };
  const file = (s: Start): Start => ({ ...s, source: { type: "file", url: s.sound!, sound: true }, from: at });
  /** 看不到畫面了：從同一秒改播聲音檔。回傳有沒有換。 */
  const hide = (): boolean => {
    if (!o?.sound || now !== "yt" || asked || !(going || Date.now() - stopped < JUST_MS)) return false;
    instead = true;
    put("av", file(o), true);
    if (pair && silent) cur()?.mute(true);
    return true;
  };
  /** 按了播放就開始讀聲音檔，不等 YouTube 動：iPad 讀檔頭要好幾秒，沒讀好就縮小會沒有聲音。 */
  const ready = () => {
    if (APPLE && now === "yt" && o?.sound) get("av").prime!(o.sound, true);
  };
  const nudge = () => {
    const was = o;
    if (now === "yt" && going) for (const ms of NUDGE_MS) setTimeout(() => document.hidden && o === was && now === "yt" && !going && !asked && cur()?.play(), ms);
  };
  /** 回來了：換回畫面，從聲音播到的那一秒接著播。 */
  const show = () => {
    if (!instead || !o) return;
    instead = false;
    const was = going;
    // 縮小的時候接到下一支了：YouTube 的框裡還是上一支。
    if (framed?.source !== o.source) return put("yt", { ...o, from: at }, was);
    const e = face("yt");
    e.rate(o.rate);
    if (pair && was) {
      // 聲音不停，畫面去追它：畫面要一下子才會動，先跳到前面一點。
      ticked = Date.now() + 3000;
      real.reset();
      get("av").along!(at, o.rate, silent, true);
      aim = { sec: at + 0.7, till: Date.now() + 3000 };
      e.seek(at + 0.7);
      return e.play();
    }
    made.av?.e.pause();
    e.seek(at);
    if (was) e.play();
  };
  // 畫面停住了（廣告、等網路、被別的 App 停掉），聲音也停下來等；它一動 follow 會再接上。
  // 縮小時 YouTube 常常比「畫面看不到了」的通知更早停，所以等一下才算。
  const still = () => {
    setTimeout(still, 300);
    if (now !== "yt" || !ticked || document.hidden || Date.now() - ticked <= STILL_MS) return;
    ticked = 0;
    real.reset();
    made.av?.e.apart?.();
  };
  if (APPLE) setTimeout(still, 300);
  if (PHONE) document.addEventListener("visibilitychange", () => (document.hidden ? hide() || nudge() : show()));
  return {
    load(next, play) {
      o = next;
      at = next.from;
      going = asked = false;
      stopped = cut = ticked = 0;
      hushed = false;
      if (APPLE) apart(true);
      instead = play && PHONE && document.hidden && isYt(next.source) && !!next.sound;
      put(instead || !isYt(next.source) ? "av" : "yt", instead ? file(next) : next, play);
      if (play) ready();
    },
    play() {
      asked = silent = hushed = false;
      ready();
      if (PHONE && o?.sound) get("av").wake?.();
      cur()?.play();
    },
    pause() {
      asked = true;
      if (now === "yt") made.av?.e.apart?.();
      cur()?.pause();
    },
    seek(sec) {
      real.reset();
      aim = { sec, till: Date.now() + 3000 };
      cur()?.seek(sec);
    },
    rate(x) {
      if (o) o = { ...o, rate: x };
      real.reset();
      cur()?.rate(x);
    },
    mute(on) {
      silent = on;
      cur()?.mute(on);
    },
    raw: (on) => cur()?.raw?.(on),
    wake: () => get("av").wake?.(),
    stop() {
      if (APPLE) apart(true);
      for (const m of Object.values(made)) m.e.stop();
      now = o = framed = null;
      instead = false;
    },
    mount(el) {
      if (el instanceof HTMLElement && home.parentElement !== el) el.append(home);
    },
  };
}

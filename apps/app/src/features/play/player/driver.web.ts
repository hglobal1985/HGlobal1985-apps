/**
 * 換影片時決定用哪一個播放程式：YouTube 或自己的。兩個都只建一次，換過去時另一個停住、藏在下面。
 * YouTube 在手機一縮小（切到別的 App、關螢幕）就停：有存聲音檔的，縮小的那一刻從同一秒改播聲音檔，回來再換回畫面
 * （docs/old-rules/line-locker.md「縮小畫面時改播聲音檔」；電腦的瀏覽器縮小也會繼續播，不用換）。
 */
import { video } from "@kit/theme/tokens.ts";
import { av } from "./av.web.ts";
import type { Driver } from "./driver.ts";
import { type Engine, type Report, type Start, isYt } from "./types.ts";
import { youtube } from "./yt.web.ts";

type Kind = "yt" | "av";
const PHONE = matchMedia("(pointer: coarse)").matches;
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
  const heard: Report = {
    ...out,
    time(sec) {
      out.time((at = sec));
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
        if (p === "playing" && !document.hidden) get("av").prime?.(o.sound);
        if (p === "paused" && !asked) {
          stopped = Date.now();
          if (document.hidden && hide()) return;
        }
      }
      out.phase(p);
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
    return true;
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
    made.av?.e.pause();
    e.rate(o.rate);
    e.seek(at);
    if (was) e.play();
  };
  if (PHONE) document.addEventListener("visibilitychange", () => (document.hidden ? hide() || nudge() : show()));
  return {
    load(next, play) {
      o = next;
      at = next.from;
      going = asked = false;
      stopped = 0;
      instead = play && PHONE && document.hidden && isYt(next.source) && !!next.sound;
      put(instead || !isYt(next.source) ? "av" : "yt", instead ? file(next) : next, play);
    },
    play() {
      asked = false;
      if (PHONE && o?.sound) get("av").wake?.();
      cur()?.play();
    },
    pause() {
      asked = true;
      cur()?.pause();
    },
    seek: (sec) => cur()?.seek(sec),
    rate(x) {
      if (o) o = { ...o, rate: x };
      cur()?.rate(x);
    },
    mute: (on) => cur()?.mute(on),
    raw: (on) => cur()?.raw?.(on),
    wake: () => get("av").wake?.(),
    stop() {
      for (const m of Object.values(made)) m.e.stop();
      now = o = framed = null;
      instead = false;
    },
    mount(el) {
      if (el instanceof HTMLElement && home.parentElement !== el) el.append(home);
    },
  };
}

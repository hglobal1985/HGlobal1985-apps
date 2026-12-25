/** 換影片時決定用哪一個播放程式：YouTube 或自己的。兩個都只建一次，換過去時另一個停住、藏在下面。 */
import { video } from "@kit/theme/tokens.ts";
import { av } from "./av.web.ts";
import type { Driver } from "./driver.ts";
import { type Engine, type Report, isYt } from "./types.ts";
import { youtube } from "./yt.web.ts";

type Kind = "yt" | "av";
export function makeDriver(out: Report): Driver {
  /** 影片的家：React 畫好外框以後放進去，之後不再搬動（YouTube 一搬就重新載入）。 */
  const home = document.createElement("div");
  home.style.cssText = `position:absolute;inset:0;overflow:hidden;background:${video.black}`;
  const made: Partial<Record<Kind, { box: HTMLElement; e: Engine }>> = {};
  let now: Kind | null = null;
  const get = (k: Kind): Engine => {
    if (!made[k]) {
      const box = document.createElement("div");
      box.style.cssText = "position:absolute;inset:0";
      home.append(box);
      // 只聽正在用的那一個。
      const mine = Object.fromEntries(Object.entries(out).map(([name, fn]) => [name, (...v: never[]) => (now === k ? (fn as (...v: never[]) => void)(...v) : undefined)])) as Report;
      made[k] = { box, e: (k === "yt" ? youtube : av)(box, mine) };
    }
    return made[k]!.e;
  };
  const cur = () => (now ? made[now]?.e : undefined);
  return {
    load(o, play) {
      const k: Kind = isYt(o.source) ? "yt" : "av";
      if (now && now !== k) made[now]?.e.stop();
      now = k;
      const e = get(k);
      // 看得到的那個不寫「visible」：外框整個藏起來時，它才會跟著藏。
      for (const [name, m] of Object.entries(made)) m.box.style.visibility = name === k ? "" : "hidden";
      e.load(o, play);
    },
    play: () => cur()?.play(),
    pause: () => cur()?.pause(),
    seek: (sec) => cur()?.seek(sec),
    rate: (x) => cur()?.rate(x),
    mute: (on) => cur()?.mute(on),
    stop() {
      cur()?.stop();
      now = null;
    },
    mount(el) {
      if (el instanceof HTMLElement && home.parentElement !== el) el.append(home);
    },
  };
}

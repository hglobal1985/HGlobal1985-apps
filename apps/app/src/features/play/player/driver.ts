/** 手機 App 版還沒有播放程式（上架 App 時再接原生的）；先留著一樣的名字，畫面才能共用。 */
import type { Report, Start } from "./types.ts";

export type Driver = {
  load(o: Start, play: boolean): void;
  play(): void;
  pause(): void;
  seek(sec: number): void;
  rate(x: number): void;
  mute(on: boolean): void;
  stop(): void;
  /** 露出 YouTube 原本的畫面。 */
  raw(on: boolean): void;
  /** 在手指按下去的那一刻叫，等一下才准出聲音。 */
  wake(): void;
  /** 影片放進哪一個框（只在網頁用）。 */
  mount(el: unknown): void;
};
export function makeDriver(out: Report): Driver {
  const no = () => out.bad({ why: "net", text: "這個版本還不能播放，請用網頁打開" });
  return { load: no, play: no, pause: () => undefined, seek: () => undefined, rate: () => undefined, mute: () => undefined, wake: () => undefined, stop: () => undefined, raw: () => undefined, mount: () => undefined };
}

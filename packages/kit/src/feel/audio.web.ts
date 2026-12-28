/** 網頁上唯一的一個發聲器：按鈕音效和背景音樂共用。沒有聲音要出的時候讓它睡，省電；人離開 App 就馬上關，回來才開。 */
import { awayNow, onAway } from "./away.web.ts";

let ctx: AudioContext | null = null;
let rest = 0;
/** 背景音樂正在播：先不要睡。 */
let busy = false;
/** 已經叫它睡了（它要過一下才會真的睡著，看 state 不準）。 */
let slept = false;

const wake = () => {
  if (!ctx || (!slept && ctx.state === "running")) return;
  slept = false;
  void ctx.resume().catch(() => undefined);
};
const sleep = () => {
  slept = true;
  void ctx?.suspend().catch(() => undefined);
};
/** 人不在 App 裡一律是 null：誰都不可以出聲。 */
export function audio(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor || awayNow()) return null;
  ctx ??= new Ctor();
  wake();
  later();
  return ctx;
}
export function keepAwake(on: boolean): void {
  busy = on;
  later();
}
function later(): void {
  clearTimeout(rest);
  if (!busy) rest = window.setTimeout(sleep, 6000);
}
onAway((now) => {
  if (now) sleep();
  else if (busy) wake();
});

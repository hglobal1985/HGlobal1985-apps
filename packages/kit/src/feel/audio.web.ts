/** 網頁上唯一的一個發聲器：按鈕音效和背景音樂共用。沒有聲音要出的時候讓它睡，省電。 */
let ctx: AudioContext | null = null;
let rest = 0;
/** 背景音樂正在播：先不要睡。 */
let busy = false;

export function audio(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
  later();
  return ctx;
}
export function keepAwake(on: boolean): void {
  busy = on;
  later();
}
function later(): void {
  clearTimeout(rest);
  if (!busy) rest = window.setTimeout(() => void ctx?.suspend().catch(() => undefined), 6000);
}

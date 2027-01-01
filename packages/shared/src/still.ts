/** 教材的固定縮圖是影片的哪一格（伺服器抓圖、編輯畫面判斷「這張還是不是現在要的」共用）。 */
export type StillFrom = { type: string; ref: string; start: number | null; end: number | null; thumbSec: number | null; aiSec: number | null };
/** 人指定的那一格抓好了沒（POST /studio/frames）：wait＝正在抓、done＝好了（pic 是那張圖）、fail＝試了五次都抓不到（why 是原因）。tries＝失敗過幾次。 */
export type FrameAnswer = { state: "wait" | "done" | "fail"; tries: number; pic?: string; why?: string };
/** 要抓哪一格；不是這兩種影片（乾淨世界用它自己的封面）回 null。 */
export function stillSec(x: StillFrom): number | null {
  if (x.type !== "youtube" && x.type !== "mux") return null;
  if (x.thumbSec !== null) return x.thumbSec;
  const from = x.start ?? 0;
  if (x.aiSec !== null && x.aiSec >= from && (x.end === null || x.aiSec <= x.end)) return x.aiSec;
  return x.end !== null && x.end > from && from + 20 >= x.end ? Math.floor((from + x.end) / 2) : from + 20;
}
/** 這張圖是「哪支影片的哪一秒」：換了影片或時間就不一樣。 */
export const stillSrc = (x: StillFrom): string | null => {
  const sec = stillSec(x);
  return sec === null ? null : `${x.type}:${x.ref}@${Number(sec)}`;
};
/** 搬來的舊寫法秒數可能帶 .0，算同一張。 */
export const sameStill = (a: string | null, b: string | null): boolean => {
  const read = (s: string | null) => /^(\w+:.+)@([\d.]+)$/.exec(s ?? "");
  const [x, y] = [read(a), read(b)];
  return !!x && !!y && x[1] === y[1] && Number(x[2]) === Number(y[2]);
};

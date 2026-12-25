/**
 * 裝置的名字：給本人在「登入與裝置」看，認得出是哪一台就好。
 * 只從瀏覽器資訊猜一個大概；iPad 的 Safari 會說自己是 Mac，分不出來。
 */
const machine = (ua: string): string =>
  /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android 手機" : "Android 平板") : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows 電腦" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "電腦" : "其他裝置";
/** 順序很重要：LINE、Edge 這些瀏覽器的資訊裡也都有 Chrome、Safari 的字。 */
const BROWSERS: [RegExp, string][] = [
  [/\bLine\//i, "LINE 裡面"],
  [/FBAN|FBAV|FB_IAB/, "Facebook 裡面"],
  [/Instagram/, "Instagram 裡面"],
  [/MicroMessenger/, "微信裡面"],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser/, "三星瀏覽器"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
/** home＝從主畫面的圖示打開的（它和瀏覽器的登入是分開的，要分得出來）。 */
export function deviceOf(ua: string | null | undefined, home = false): string | null {
  if (!ua) return null;
  return `${machine(ua)} ${home ? "主畫面圖示" : (BROWSERS.find(([re]) => re.test(ua))?.[1] ?? "瀏覽器")}`;
}

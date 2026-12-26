/**
 * 會員用過哪些裝置（後台「會員」裡只有超級管理員看得到）：有人說「我的手機壞掉」時，才知道是哪一款手機、哪個瀏覽器。
 * 前台只送瀏覽器本來就會說的資料（DeviceRaw），由 describeDevice 換成看得懂的字。
 */
export type DeviceRaw = {
  ua: string;
  /** 螢幕（CSS 點）與像素倍數。 */
  w: number;
  h: number;
  dpr: number;
  /** 網頁可用範圍，例如 390x763。 */
  viewport: string;
  /** 從主畫面的圖示打開的。 */
  standalone: boolean;
  /** 安卓的 Chrome 才會說的真正型號與系統版本。 */
  model: string;
  osVer: string;
  touch: boolean;
  lang: string;
  net: string;
  memory: number;
  app: string;
};
export type DeviceInfo = { model: string; os: string; browser: string; screen: string; viewport: string; standalone: boolean; lang: string; net: string; memory: number; app: string; ua: string };
export type MemberDevice = DeviceInfo & { firstAt: string; lastAt: string };
/** 每位會員最多記幾種（超過的拿掉最久沒用的）。 */
export const MEMBER_DEVICES_MAX = 8;
/** 隔多久才再記一次。 */
export const DEVICE_EVERY_MS = 3600_000;

/** iPhone 不提供型號，只能用螢幕大小對照出「可能是哪幾款」（鍵＝短邊x長邊@倍數）。 */
const IPHONES: Record<string, string> = {
  "320x568@2": "iPhone SE（第 1 代）／5s",
  "375x667@2": "iPhone SE（第 2、3 代）／8／7／6s",
  "414x736@3": "iPhone 8 Plus／7 Plus／6s Plus",
  "375x812@3": "iPhone X／XS／11 Pro／12 mini／13 mini",
  "414x896@2": "iPhone XR／11",
  "414x896@3": "iPhone XS Max／11 Pro Max",
  "390x844@3": "iPhone 12／13／14／16e",
  "428x926@3": "iPhone 12 Pro Max／13 Pro Max／14 Plus",
  "393x852@3": "iPhone 14 Pro／15／15 Pro／16",
  "430x932@3": "iPhone 14 Pro Max／15 Plus／15 Pro Max／16 Plus",
  "402x874@3": "iPhone 16 Pro／17／17 Pro",
  "440x956@3": "iPhone 16 Pro Max／17 Pro Max",
  "420x912@3": "iPhone Air",
};

const ver = (ua: string, re: RegExp) => re.exec(ua)?.[1]?.replace(/_/g, ".") ?? "";

function browserOf(ua: string, ios: boolean, standalone: boolean): string {
  const list: [string, RegExp][] = [
    ["LINE 內建瀏覽器", /\bLine\/([\d.]+)/],
    ["Facebook 內建瀏覽器", /\bFBAV\/([\d.]+)/],
    ["Instagram 內建瀏覽器", /\bInstagram ([\d.]+)/],
    ["Chrome（iPhone 版）", /\bCriOS\/([\d.]+)/],
    ["Firefox（iPhone 版）", /\bFxiOS\/([\d.]+)/],
    ["Edge（iPhone 版）", /\bEdgiOS\/([\d.]+)/],
    ["DuckDuckGo", /\b(?:Ddg|DuckDuckGo)\/([\d.]+)/],
    ["三星瀏覽器", /\bSamsungBrowser\/([\d.]+)/],
    ["Edge", /\bEdg(?:A)?\/([\d.]+)/],
    ["Opera", /\bOPR\/([\d.]+)/],
    ["Firefox", /\bFirefox\/([\d.]+)/],
    ["Chrome", /\bChrome\/([\d.]+)/],
    ["Safari", /\bVersion\/([\d.]+).*Safari/],
  ];
  for (const [name, re] of list) {
    const m = re.exec(ua);
    if (m) return ios && standalone && name === "Safari" ? `主畫面 App（Safari 核心 ${m[1]}）` : `${name} ${m[1]!.split(".").slice(0, 2).join(".")}`;
  }
  return ios && standalone ? "主畫面 App（Safari 核心）" : "其他瀏覽器";
}

export function describeDevice(r: DeviceRaw): DeviceInfo {
  const { ua } = r;
  const a = Math.round(Math.min(r.w, r.h));
  const b = Math.round(Math.max(r.w, r.h));
  const dpr = Math.round(r.dpr * 100) / 100;
  const iphone = /iPhone|iPod/.test(ua);
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && r.touch); // iPadOS 的瀏覽器自稱 Mac
  const android = /Android/.test(ua);
  let model = "電腦";
  let os = /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Macintosh/.test(ua) ? "macOS" : "其他系統";
  if (iphone || ipad) {
    // 新版 iPhone 的系統版本寫在 Version/ 後面，「iPhone OS」那一段固定停在舊數字；兩個取大的。
    const osv = ver(ua, /OS (\d+(?:_\d+)*) like Mac/);
    const saf = ver(ua, /Version\/([\d.]+)/);
    model = ipad ? "iPad" : IPHONES[`${a}x${b}@${dpr}`] ?? "iPhone（型號無法判斷）";
    os = `${ipad ? "iPadOS" : "iOS"} ${Number.parseFloat(saf) > Number.parseFloat(osv || "0") ? saf : osv}`.trim();
  } else if (android) {
    const m = /Android [\d.]+; ([^;)]+?)(?: Build\/|\))/.exec(ua)?.[1] ?? "";
    model = r.model || (m && m !== "K" ? m : "安卓手機（型號未提供）");
    const v = r.osVer || ver(ua, /Android ([\d.]+)/);
    os = `Android ${v.replace(/(\.0)+$/, "")}`.trim();
  }
  return { model, os, browser: browserOf(ua, iphone || ipad, r.standalone), screen: `${Math.round(a * dpr)}×${Math.round(b * dpr)}（${a}×${b}，${dpr} 倍）`, viewport: r.viewport, standalone: r.standalone, lang: r.lang, net: r.net, memory: r.memory, app: r.app, ua };
}

/** 收下前端送來的資料：只留認得的欄位、限制長度；格式不對回 null。 */
export function cleanDeviceRaw(x: unknown): DeviceRaw | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const s = (k: string, max: number) => (typeof o[k] === "string" ? (o[k] as string).slice(0, max) : "");
  const n = (k: string, max: number) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? Math.min(max, Math.max(0, o[k] as number)) : 0);
  const ua = s("ua", 300);
  if (!ua) return null;
  return { ua, w: n("w", 20000), h: n("h", 20000), dpr: n("dpr", 10) || 1, viewport: s("viewport", 20), standalone: o.standalone === true, model: s("model", 60), osVer: s("osVer", 20), touch: o.touch === true, lang: s("lang", 20), net: s("net", 20), memory: n("memory", 1024), app: s("app", 12) };
}
/** 同一種裝置的代號：版本更新不算新裝置。 */
export const deviceKey = (d: DeviceInfo): string => [d.model, d.os.split(" ")[0], d.browser.replace(/[\d.]+/g, "").trim(), d.screen, d.standalone ? "app" : "web"].join("|").slice(0, 200);

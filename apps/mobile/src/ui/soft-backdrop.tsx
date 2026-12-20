import { createElement, useEffect, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";

/**
 * 超級模糊底圖（杜杜龍 2026-12-07 統一規格，全站唯一一份）：
 * **看不出原本畫面的內容，但保留原本畫面的色彩漸層**；不論框多大、哪支手機，模糊程度都一樣。
 *
 * 做法（網頁）：把「真正的畫面」（直式影片那條、或整張直式圖）縮成 32×18 小圖 → 方框模糊 3 次（半徑 2）
 * → 放大成 128×72 → 再方框模糊 2 次（半徑 3）抹平格子 → 存成小 JPEG 當背景（拉滿整個框）。
 * 模糊程度＝框寬的固定比例，不靠瀏覽器的 CSS filter（有些手機瀏覽器會忽略它，之前有的完全清晰、有的一片灰就是這個原因）。
 * 讀不到圖片像素時（別的網站的圖、不允許跨站讀取）才退回 CSS 模糊，強度同樣依框寬比例。App 版用 blurRadius。
 *
 * 另外判斷 YouTube 自動截圖是不是「直式／非 16:9 影片」（YouTube 會在兩側補黑邊、淡模糊或放大的畫面）：
 * 1. 接縫線（優先）：真正畫面的左右邊界有一條明顯的直線，而且兩側比中間模糊很多；
 * 2. 純色邊（黑邊、白邊）：從外往內找到開始有細節的位置，左右對稱才算。
 * 找到的邊界再往內縮 2 格（160 寬座標），不帶到邊界的黑線。
 * 回傳 strip＝中間真正畫面佔的寬度比例（0＝不是）。2026-12-07 用 171 張正式站縮圖驗證。
 */
export const BACKDROP_DIM = "rgba(0,0,0,0.12)";
/** 讀不到像素時的 CSS 模糊強度（框寬的比例）。 */
const CSS_BLUR_RATIO = 0.09;

type Info = { strip: number; bg: string | null };
const cache = new Map<string, Info>();
const waiting = new Map<string, Promise<Info>>();

function boxBlur(d: Uint8ClampedArray, w: number, h: number, r: number, passes: number) {
  const tmp = new Float32Array(w * h * 3);
  const src = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) src[i * 3 + c] = d[i * 4 + c]!;
  for (let p = 0; p < passes; p++) {
    for (const horiz of [true, false]) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          let a = 0;
          let b = 0;
          let g = 0;
          for (let k = -r; k <= r; k++) {
            const xx = horiz ? Math.min(w - 1, Math.max(0, x + k)) : x;
            const yy = horiz ? y : Math.min(h - 1, Math.max(0, y + k));
            const j = (yy * w + xx) * 3;
            a += src[j]!;
            g += src[j + 1]!;
            b += src[j + 2]!;
          }
          const n = 2 * r + 1;
          const o = (y * w + x) * 3;
          tmp[o] = a / n;
          tmp[o + 1] = g / n;
          tmp[o + 2] = b / n;
        }
      src.set(tmp);
    }
  }
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) d[i * 4 + c] = src[i * 3 + c]!;
}

/** YouTube 縮圖：中間真正畫面的左右邊界（160 寬座標）；不是直式回傳 null。 */
function detectStrip(img: HTMLImageElement): [number, number] | null {
  const W = 160;
  const H = 90;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const L = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return px[i]! * 0.299 + px[i + 1]! * 0.587 + px[i + 2]! * 0.114;
  };
  const y0 = 3;
  const y1 = H - 3;
  const gx: number[] = [];
  const gy: number[] = [];
  for (let x = 0; x < W; x++) {
    let sx = 0;
    let sy = 0;
    for (let y = y0; y < y1; y++) {
      if (x < W - 1) sx += Math.abs(L(x + 1, y) - L(x, y));
      sy += Math.abs(L(x, y + 1) - L(x, y));
    }
    if (x < W - 1) gx.push(sx / (y1 - y0));
    gy.push(sy / (y1 - y0));
  }
  const det = (x: number) => gx[Math.min(x, W - 2)]! + gy[x]!;
  // B：接縫線
  const seam = (k: number) => {
    const nb: number[] = [];
    for (let j = k - 5; j <= k + 5; j++) if (j >= 0 && j < W - 1 && Math.abs(j - k) > 1) nb.push(gx[j]!);
    nb.sort((a, b) => a - b);
    return gx[k]! / ((nb[nb.length >> 1] ?? 0) + 1);
  };
  let best = 0;
  let bk = 0;
  let br = 0;
  for (let k = 8; k < 72; k++)
    for (const d of [-1, 0, 1]) {
      const r = W - 2 - k + d;
      const sc = Math.min(seam(k), seam(r));
      if (sc > best) [best, bk, br] = [sc, k, r];
    }
  let side = 0;
  for (let x = 1; x < bk - 1; x++) side += gy[x]!;
  for (let x = br + 2; x < W - 1; x++) side += gy[x]!;
  side /= Math.max(1, bk - 2 + (W - 3 - br));
  let mid = 0;
  for (let x = bk + 2; x < br - 1; x++) mid += gy[x]!;
  mid /= Math.max(1, br - bk - 3);
  const rr = mid ? side / mid : 9;
  // 接縫線優先（有些縮圖最外側還有一條細黑邊，先看純色邊會把 YouTube 補的模糊邊也當成畫面）；往內縮 2 格，不會帶到邊界的黑線。
  if ((best >= 3 && rr <= 0.5) || (best >= 1.7 && rr <= 0.32)) return [bk + 2, br - 1];
  // A：純色邊
  let kL = 0;
  while (kL < 75 && det(kL) < 1.2) kL++;
  let kR = W - 1;
  while (kR > 85 && det(kR) < 1.2) kR--;
  const mL = kL;
  const mR = W - 1 - kR;
  if (mL >= 10 && mR >= 10 && Math.abs(mL - mR) <= 3) return [mL + 2, W - mR - 2];
  return null;
}

/** 把圖片的 [x0,x1)（0～1 比例）那一段做成統一規格的模糊底圖（data URL）。 */
function makeBackdrop(img: HTMLImageElement, x0: number, x1: number): string {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const a = document.createElement("canvas");
  a.width = 32;
  a.height = 18;
  const ca = a.getContext("2d", { willReadFrequently: true })!;
  ca.imageSmoothingQuality = "high";
  ca.drawImage(img, x0 * iw, 0, Math.max(1, (x1 - x0) * iw), ih, 0, 0, 32, 18);
  const da = ca.getImageData(0, 0, 32, 18);
  boxBlur(da.data, 32, 18, 2, 3);
  ca.putImageData(da, 0, 0);
  const b = document.createElement("canvas");
  b.width = 128;
  b.height = 72;
  const cb = b.getContext("2d", { willReadFrequently: true })!;
  cb.imageSmoothingQuality = "high";
  cb.drawImage(a, 0, 0, 128, 72);
  const db = cb.getImageData(0, 0, 128, 72);
  boxBlur(db.data, 128, 72, 3, 2);
  cb.putImageData(db, 0, 0);
  return b.toDataURL("image/jpeg", 0.85);
}

function analyze(uri: string, detect: boolean): Promise<Info> {
  const key = `${detect ? 1 : 0}|${uri}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const w = waiting.get(key);
  if (w) return w;
  const p = new Promise<Info>((resolve) => {
    const done = (v: Info) => {
      cache.set(key, v);
      waiting.delete(key);
      resolve(v);
    };
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const s = detect ? detectStrip(img) : null;
        const strip = s ? (s[1] - s[0]) / 160 : 0;
        // 中間畫面幾乎滿版（>0.9）就當一般橫式圖，不另外處理。
        const use = s && strip >= 0.25 && strip <= 0.9 ? s : null;
        done({ strip: use ? strip : 0, bg: makeBackdrop(img, use ? use[0] / 160 : 0, use ? use[1] / 160 : 1) });
      } catch {
        done({ strip: 0, bg: null }); // 讀不到像素：退回 CSS 模糊
      }
    };
    img.onerror = () => done({ strip: 0, bg: null });
    img.src = uri;
  });
  waiting.set(key, p);
  return p;
}

/**
 * YouTube 影片畫面的寬高比（杜杜龍 2026-12-20「直式拍攝的 YouTube 按全螢幕變成橫式」）：YouTube 量不到影片尺寸，
 * 改用 16:9 的 mqdefault 縮圖判斷中間真正畫面佔多寬（同一套 detectStrip）：寬高比＝比例×16/9，不是直式回傳 16/9。
 * 只在網頁有效；讀不到縮圖也當 16/9（照舊轉橫）。ytAspectNow＝已經算好的值（沒有回傳 null），給「按下全螢幕」當下同步使用。
 */
const ytAspects = new Map<string, number>();
export const ytThumbForShape = (videoId: string) => `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
export function ytAspect(videoId: string): Promise<number> {
  const hit = ytAspects.get(videoId);
  if (hit) return Promise.resolve(hit);
  if (Platform.OS !== "web" || !videoId) return Promise.resolve(16 / 9);
  return analyze(ytThumbForShape(videoId), true).then((i) => {
    const a = i.strip > 0 ? (i.strip * 16) / 9 : 16 / 9;
    ytAspects.set(videoId, a);
    return a;
  });
}
export const ytAspectNow = (videoId: string): number | null => ytAspects.get(videoId) ?? null;

/** 讀取（並快取）一張圖的模糊底圖；detect＝順便判斷 YouTube 直式影片（只對 i.ytimg.com 有效）。 */
export function useSoftInfo(uri: string, detect = false): Info | null {
  const web = Platform.OS === "web" && !!uri;
  const yt = detect && /^https:\/\/i\.ytimg\.com\//.test(uri);
  const key = `${yt ? 1 : 0}|${uri}`;
  const [info, setInfo] = useState<Info | null>(() => (web ? (cache.get(key) ?? null) : null));
  useEffect(() => {
    if (!web) return;
    let alive = true;
    setInfo(cache.get(key) ?? null);
    void analyze(uri, yt).then((v) => alive && setInfo(v));
    return () => {
      alive = false;
    };
  }, [uri, yt, key, web]);
  return info;
}

/** 鋪滿整個框的超級模糊底圖（含一層淡淡變暗）；bg 由 useSoftInfo 取得，沒有時自動退回。 */
export function SoftBackdrop({ uri, info }: { uri: string; info?: Info | null }) {
  const [w, setW] = useState(0);
  if (Platform.OS !== "web")
    return (
      <>
        <Image source={{ uri }} blurRadius={40} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: BACKDROP_DIM }]} />
      </>
    );
  const bg = info?.bg;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} onLayout={(e) => setW(e.nativeEvent.layout.width)} pointerEvents="none">
      {bg
        ? createElement("div", { "aria-hidden": true, style: { position: "absolute", inset: 0, backgroundImage: `url(${bg})`, backgroundSize: "100% 100%" } })
        : info === undefined || info
          ? createElement("div", {
              "aria-hidden": true,
              style: { position: "absolute", inset: 0, backgroundImage: `url("${uri.replace(/"/g, "%22")}")`, backgroundSize: "cover", backgroundPosition: "center", filter: `blur(${Math.max(8, Math.round((w || 160) * CSS_BLUR_RATIO))}px)`, transform: "scale(1.3)" },
            })
          : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: BACKDROP_DIM }]} />
    </View>
  );
}

import { createElement, useEffect, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { BlurredContain } from "@/ui/stage-frame";

/** YouTube 直式短影音的橫式縮圖裡，中間那條真正影片畫面佔的寬度比例（9:16 放進 16:9）。 */
const SHORTS_STRIP = 81 / 256;
const ytCache = new Map<string, number>();

/**
 * YouTube 自動截圖（i.ytimg.com）是不是「直式影片」：YouTube 會把直式影片放中間、兩側補一層淡淡的模糊（或黑邊）。
 * 網頁用 canvas 看最外側兩邊有沒有細節；YouTube 圖片允許跨站讀取。回傳中間真正畫面佔的寬度比例（0＝不是直式）。App 版不判斷（照常鋪滿）。
 */
function useYtShorts(uri: string): number {
  const yt = Platform.OS === "web" && /^https:\/\/i\.ytimg\.com\//.test(uri);
  const [strip, setStrip] = useState(() => (yt ? (ytCache.get(uri) ?? 0) : 0));
  useEffect(() => {
    if (!yt) return setStrip(0);
    if (ytCache.has(uri)) return setStrip(ytCache.get(uri)!);
    let alive = true;
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      let res = 0;
      try {
        const W = 128;
        const H = 72;
        const cv = document.createElement("canvas");
        cv.width = W;
        cv.height = H;
        const ctx = cv.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;
        const lum = (x: number, y: number) => {
          const i = (y * W + x) * 4;
          return px[i]! * 0.3 + px[i + 1]! * 0.59 + px[i + 2]! * 0.11;
        };
        // 每一欄的清晰度（相鄰像素差）。
        const col: number[] = [];
        for (let x = 0; x < W - 1; x++) {
          let s = 0;
          for (let y = 2; y < H - 3; y++) s += Math.abs(lum(x + 1, y) - lum(x, y)) + Math.abs(lum(x, y + 1) - lum(x, y));
          col.push(s / (H - 5));
        }
        const avg = (a: number, b: number) => col.slice(a, b).reduce((t, v) => t + v, 0) / Math.max(1, b - a);
        const inner = avg(48, 80);
        // 最外側兩邊幾乎沒有細節（YouTube 補的模糊或黑邊）＝直式影片；橫式影片兩邊一樣清楚。
        if (inner > 3 && avg(1, 20) < Math.max(2.5, inner * 0.12) && avg(108, 126) < Math.max(2.5, inner * 0.12)) {
          // 純色黑邊：邊界算得出來就照實際寬度；YouTube 模糊邊：用 9:16 的固定寬度。
          let m = 0;
          for (let k = 6; k <= 58; k++)
            if (avg(1, k - 1) < 0.6 && avg(W - k + 1, W - 2) < 0.6) m = k;
            else break;
          res = m >= 30 ? (W - 2 * m) / W : SHORTS_STRIP;
        }
      } catch {
        res = 0;
      }
      ytCache.set(uri, res);
      if (alive) setStrip(res);
    };
    img.src = uri;
    return () => {
      alive = false;
    };
  }, [uri, yt]);
  return strip;
}

/**
 * 橫式縮圖框裡的封面圖（杜杜龍 2026-12-07 統一成模組）：橫式圖照常鋪滿（cover）；
 * **直式圖**（高比寬大）完整顯示在中間，兩側用「同一張圖放大＋超級模糊」填滿——設定與影片播放器的底圖完全一樣（`BlurredContain`）。
 * **YouTube 直式短影音的自動截圖**（YouTube 自己補了淡淡模糊的兩側）：只留中間那條真正的影片畫面，兩側換成同一組超級模糊（杜杜龍 2026-12-07）。
 * 清單列縮圖（`RowThumb`）等橫式框都用它；要改模糊做法只改 `BlurredContain`。
 */
export function CoverFill({ uri, label }: { uri: string; label?: string }) {
  const [portrait, setPortrait] = useState(false);
  const [w, setW] = useState(0);
  const strip = useYtShorts(uri);
  useEffect(() => {
    let alive = true;
    setPortrait(false);
    Image.getSize(
      uri,
      (iw, ih) => alive && setPortrait(ih > iw),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [uri]);
  if (portrait) return <BlurredContain uri={uri} label={label} />;
  if (strip && Platform.OS === "web") {
    const sw = w * strip;
    return (
      <View style={StyleSheet.absoluteFill} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {createElement("div", {
          "aria-hidden": true,
          style: { position: "absolute", inset: 0, backgroundImage: `url("${uri.replace(/"/g, "%22")}")`, backgroundSize: "cover", backgroundPosition: "center", filter: "blur(28px)", transform: "scale(1.25)" },
        })}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.15)" }]} />
        {w ? (
          <View style={{ position: "absolute", top: 0, bottom: 0, left: (w - sw) / 2, width: sw, overflow: "hidden" }}>
            <Image source={{ uri }} resizeMode="cover" style={{ position: "absolute", top: 0, bottom: 0, left: -(w - sw) / 2, width: w }} accessibilityLabel={label} accessibilityIgnoresInvertColors />
          </View>
        ) : null}
      </View>
    );
  }
  return <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors />;
}

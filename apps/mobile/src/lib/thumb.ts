import { PixelRatio } from "react-native";
import { THUMB_AVATAR_WIDTH } from "@/api/client";
import { useUiConfig } from "@/state/ui-config";

/**
 * Cloudflare 即時縮圖（杜杜龍 2026-11-20，小範圍試用）：手機寬度（<600）的小卡縮圖改要「縮小版」，
 * 伺服器沒開、縮不了就自動回原圖。判斷與挑尺寸只在這裡；設定在「設定 › Cloudflare即時縮圖」。
 */
export function useThumb(): (url: string, cssWidth: number) => string {
  const { config } = useUiConfig();
  const t = config.app.thumb;
  return (url, cssWidth) => {
    if (!t?.enabled || !url.includes("/media/pub") || /[?&]w=/.test(url)) return url;
    // 容許 10% 的誤差：166px 的小卡片需要 332px，若只開 320／960 兩種尺寸，不容許誤差就會被迫抓 960 的大圖（首頁圖片多 2 倍以上）；
    // 320 放大到 332 肉眼看不出差異。（杜杜龍 2026-12-08 深度健康檢查）
    const need = cssWidth * Math.min(PixelRatio.get(), 2) * 0.9;
    // 手機用設定頁勾選的尺寸；平板、電腦的大圖再加 1280、1600（杜杜龍 2026-11-20，後端固定允許）。
    const sorted = [...new Set([...t.widths, 1280, 1600])].sort((a, b) => a - b);
    const w = sorted.find((x) => x >= need) ?? sorted[sorted.length - 1];
    return w ? `${url}${url.includes("?") ? "&" : "?"}w=${w}&r=3` : url; // r＝縮圖版本，改版時加一，避開手機瀏覽器裡舊的快取
  };
}

/**
 * 有透明背景的圖（品牌 logo、PNG）專用（杜杜龍 2026-11-20）：縮圖格式是 JPEG 會失去透明，所以只有在設定頁把格式選成 WebP／AVIF／PNG（保留透明）時才縮，
 * 否則維持原圖。其餘規則同 useThumb。
 */
export function useThumbAlpha(): (url: string, cssWidth: number) => string {
  const { config } = useUiConfig();
  const thumb = useThumb();
  const f = config.app.thumb?.format;
  return (url, cssWidth) => (f === "webp" || f === "avif" || f === "png" ? thumb(url, cssWidth) : url);
}

/**
 * 圓形大頭照專用（杜杜龍 2026-12-08）：頭像在畫面上只有 52～72 點，抓 160×160 的小縮圖就夠（每張約 3～5KB，是 320 寬的四分之一）；
 * 後端固定允許 160、正方形並以人臉為中心裁切，不必在設定頁勾選、也不影響其他卡片。頭像比 160 還大時照一般規則（useThumb）。
 */
export function useAvatarThumb(): (url: string, cssSize: number) => string {
  const { config } = useUiConfig();
  const thumb = useThumb();
  const on = !!config.app.thumb?.enabled;
  return (url, cssSize) => {
    if (!on || !url.includes("/media/pub") || /[?&]w=/.test(url)) return url;
    if (cssSize * Math.min(PixelRatio.get(), 2) * 0.9 > THUMB_AVATAR_WIDTH) return thumb(url, cssSize);
    return `${url}${url.includes("?") ? "&" : "?"}w=${THUMB_AVATAR_WIDTH}&r=3`;
  };
}

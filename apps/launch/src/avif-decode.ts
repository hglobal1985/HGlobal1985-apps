// AVIF 解碼（杜杜龍 2026-12-15「縮圖優化，直接幫我做最佳的設計」）：
// Cloudflare 圖片轉檔服務只有企業方案才吃 AVIF 原圖（每月 5 美元的方案也不行），但相簿、封面、Line儲存櫃 2026-12 起多半存成 AVIF，
// 所以縮圖一直只能回原圖。這裡在伺服器上自己把 AVIF 解開、先縮到夠用的大小，包成 PNG，再交給圖片轉檔服務做正式的縮圖。
// 只在要產生縮圖時才載入（動態 import），平常的請求不受影響；本機測試（node）不會載入。
import decode, { init } from "@jsquash/avif/decode.js";
// wrangler 打包時把 .wasm 當成已編譯的模組
import AVIF_WASM from "@jsquash/avif/codec/dec/avif_dec.wasm";
import { encodePng, shrink } from "./avif-png.ts";

/** 解碼程式準備好了沒有（只記「好了」，不放還沒完成的等待：發起的請求被取消時，其他請求會永遠等不到）。 */
let ready = false;
const boot = async (): Promise<void> => {
  if (ready) return;
  await init(AVIF_WASM as unknown as WebAssembly.Module);
  ready = true;
};

/** AVIF 原圖太大就不解（避免伺服器記憶體與時間不夠）：檔案 12MB、畫素 2400 萬。 */
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_PIXELS = 24_000_000;

/**
 * 把 AVIF 解成 PNG，並先縮小到「長寬都不小於 minSide」（之後轉檔服務不管怎麼裁切都夠清楚）。
 * 解不開、太大回 null（呼叫端照舊回原圖）。
 */
export async function avifToPng(buf: ArrayBuffer, minSide: number): Promise<Uint8Array | null> {
  if (buf.byteLength > MAX_BYTES) return null;
  await boot();
  const img = await decode(buf).catch(() => null);
  if (!img || !img.width || !img.height || img.width * img.height > MAX_PIXELS) return null;
  const scale = Math.min(1, Math.max(minSide / img.width, minSide / img.height));
  const out = scale < 1 ? shrink(img.data, img.width, img.height, Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale))) : { data: img.data, width: img.width, height: img.height };
  return encodePng(out.data, out.width, out.height);
}

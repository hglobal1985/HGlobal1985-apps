/**
 * AVIF → PNG。Cloudflare 的縮圖服務只有企業方案才吃 AVIF，可是 2026-12 起相簿和封面多半存成 AVIF，
 * 所以在伺服器上自己解開、先縮到夠用的大小，再交給縮圖服務。只有要做新縮圖時才載入這支（動態 import）。
 */
import decode, { init } from "@jsquash/avif/decode.js";
import WASM from "@jsquash/avif/codec/dec/avif_dec.wasm";
import { encodePng, shrinkPixels } from "./image.ts";

/** 只記「好了」，不放還沒完成的等待：發起的請求被取消時，別的請求會永遠等不到。 */
let ready = false;
/** 太大就不解，避免記憶體不夠：檔案 12 MB、2400 萬畫素。 */
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_PIXELS = 24_000_000;

/** 長寬都不小於 minSide（之後怎麼裁都夠清楚）；解不開回 null，呼叫的人改給原圖。 */
export async function avifToPng(buf: ArrayBuffer, minSide: number): Promise<Uint8Array | null> {
  if (buf.byteLength > MAX_BYTES) return null;
  if (!ready) {
    await init(WASM as unknown as WebAssembly.Module);
    ready = true;
  }
  const img = await decode(buf).catch(() => null);
  if (!img?.width || !img.height || img.width * img.height > MAX_PIXELS) return null;
  const k = Math.min(1, Math.max(minSide / img.width, minSide / img.height));
  return encodePng(k < 1 ? shrinkPixels(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))) : img);
}

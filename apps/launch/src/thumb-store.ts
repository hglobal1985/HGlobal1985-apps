// 縮圖存檔（杜杜龍 2026-12-15「縮圖優化，直接幫我做最佳的設計」）：
// 1. 每張縮圖只做一次，做好存進雲端儲存（R2 的 thumbs/ 底下），之後全世界每個機房、每位第一次來的人都直接讀現成的小檔，
//    不再每個機房各算一次（原本只放在單一機房的快取，第一次來的人要等快 3 秒）。
// 2. AVIF 原圖（Cloudflare 圖片轉檔服務只有企業方案才吃）先在伺服器自己解開再縮（avif-decode.ts）。
// 3. 有些檔案副檔名寫 .avif、內容其實是 WebP（瀏覽器壓縮時沒有 AVIF 就退回 WebP），一律看檔案內容判斷真正格式。
import type { Env, R2ObjectBody } from "./d1.ts";

export type RealImage = "jpeg" | "png" | "webp" | "avif" | "gif";

/** 看檔案開頭判斷真正的圖片格式（不信副檔名與存檔時寫的類型）。 */
export function realImageType(b: Uint8Array): RealImage | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "gif";
  // ISO 媒體檔：第 4～7 位元組是 ftyp，後面的品牌是 avif／avis
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8]!, b[9]!, b[10]!, b[11]!);
    if (brand === "avif" || brand === "avis") return "avif";
  }
  return null;
}

/**
 * 準備交給圖片轉檔服務的內容：JPEG／PNG／WebP／GIF 原樣；AVIF 先解成 PNG（長寬都縮到不小於 minSide）。
 * 不認得、解不開回 null（呼叫端照舊回原圖）。
 */
export async function transformableInput(data: ArrayBuffer, minSide: number, allowAvif = true): Promise<{ body: ReadableStream; real: RealImage } | null> {
  const real = realImageType(new Uint8Array(data, 0, Math.min(32, data.byteLength)));
  if (!real) return null;
  if (real !== "avif") return { body: new Response(data).body!, real };
  if (!allowAvif) return null; // 設定 › Cloudflare即時縮圖 關掉「AVIF 照片也做縮圖」
  try {
    const { avifToPng } = await import("./avif-decode.ts");
    const png = await avifToPng(data, minSide);
    return png ? { body: new Response(png as BodyInit).body!, real } : null;
  } catch (e) {
    console.log("avif_decode_failed", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** 縮圖在雲端儲存的位置：同一張圖（含版本號）＋同一個寬度＋同一組縮圖設定＋同一個格式＝同一個檔。 */
export const thumbStoreKey = (key: string, v: string, w: number, sig: string, fmt: string): string => `thumbs/${key}/${v || "0"}-${w}-${fmt}-${sig}`;
/** 某張原圖的所有縮圖（刪原圖時一起刪）。 */
export const thumbStorePrefix = (key: string): string => `thumbs/${key}/`;

/** 讀現成的縮圖（沒有回 null）。 */
export async function readStoredThumb(env: Env, k: string): Promise<R2ObjectBody | null> {
  if (!env.MEDIA) return null;
  return env.MEDIA.get(k).catch(() => null);
}

/** 存縮圖（失敗就算了，下次再做）。 */
export async function saveStoredThumb(env: Env, k: string, body: ArrayBuffer, type: string): Promise<void> {
  if (!env.MEDIA) return;
  await env.MEDIA.put(k, body, { httpMetadata: { contentType: type } }).catch(() => undefined);
}

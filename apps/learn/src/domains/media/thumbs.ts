/** 縮圖：哪幾種寬度、放哪裡、怎麼做、每個月最多做幾張。 */
import type { R2ObjectBody, SettingValue } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { type RealImage, realImage } from "./image.ts";

export type ThumbRules = SettingValue<"thumbs">;
/** 做得出來的寬度；前台 packages/kit/src/ui/media-url.ts 的 WIDTHS 要一樣。 */
export const WIDTHS: readonly number[] = [160, 320, 960, 1280, 1600];
/** 頭像專用：正方形、對準臉。 */
export const FACE = 160;
/** 太大的圖不縮，直接給原圖，避免記憶體不夠。 */
export const MAX_BYTES = 12 * 1024 * 1024;

const sigOf = (r: ThumbRules): string => (r.kept.sig && r.kept.format === r.format && r.kept.quality === r.quality ? r.kept.sig : `${r.format}${r.quality}`);
/** 縮圖存在哪裡：同一張原圖（含版本）＋寬度＋格式畫質＝同一個檔。 */
export const thumbKey = (key: string, ver: string, w: number, r: ThumbRules): string => `thumbs/${key}/${ver.replace(/[^\w.-]/g, "") || "0"}-${w}-${r.format}-${sigOf(r)}`;
export const thumbsOf = (key: string): string => `thumbs/${key}/`;

/** 設定很少改：放記憶體十分鐘，看圖片不必每次查資料庫。 */
export async function rulesOf(b: Base): Promise<ThumbRules> {
  const had = b.mem.note<ThumbRules>("thumb-rules");
  if (had) return had;
  const r = await b.settings("thumbs");
  b.mem.keep("thumb-rules", r, 600_000);
  return r;
}

/** 這個月還可以做就佔一張。Cloudflare 照「新做幾張」算錢，所以算數和檢查放在同一句。 */
export async function takeThumb(b: Base, key: string, r: ThumbRules): Promise<boolean> {
  const kind = key.startsWith("album/") ? "album" : "cover";
  const cap = kind === "album" ? Math.floor((r.monthly * r.albumPct) / 100) : r.monthly;
  const got = await row<{ n: number }>(
    b.db,
    `INSERT INTO thumb_use (month, kind, n) SELECT ?1, ?2, 1 WHERE (SELECT COALESCE(SUM(n), 0) FROM thumb_use WHERE month = ?1) < ?3
     ON CONFLICT(month, kind) DO UPDATE SET n = n + 1 RETURNING n`,
    b.now.slice(0, 7), kind, cap,
  );
  return !!got;
}

/** 交給縮圖服務的內容：AVIF 先自己解開，其他原樣；不認得、解不開回 null。 */
export async function readable(data: ArrayBuffer, minSide: number): Promise<{ body: ReadableStream; real: RealImage } | null> {
  const real = realImage(new Uint8Array(data, 0, Math.min(32, data.byteLength)));
  if (!real) return null;
  if (real !== "avif") return { body: new Response(data).body!, real };
  const png = await (await import("./avif.ts")).avifToPng(data, minSide);
  return png && { body: new Response(png as BodyInit).body!, real };
}

/** 做一張縮圖；做不出來丟錯誤。 */
export async function makeThumb(env: Env, data: ArrayBuffer, w: number, r: ThumbRules): Promise<ArrayBuffer> {
  const input = await readable(data, w);
  if (!input || !env.IMAGES) throw new Error("這種圖片不能縮");
  const shape = w === FACE ? { width: w, height: w, fit: "cover", gravity: "face" } : { width: w, fit: "scale-down" };
  const out = await (await env.IMAGES.input(input.body).transform(shape).output({ format: `image/${r.format}`, quality: r.quality })).response().arrayBuffer();
  if (!out.byteLength) throw new Error("縮圖是空的");
  return out;
}
/** 給 LINE、Facebook 看的預覽圖：它們看不懂 WebP、AVIF，一律 JPEG。 */
export async function makeJpeg(env: Env, data: ArrayBuffer, w = 1200): Promise<ArrayBuffer> {
  const input = await readable(data, w);
  if (!input || !env.IMAGES) throw new Error("這種圖片不能轉");
  return (await env.IMAGES.input(input.body).transform({ width: w, fit: "scale-down" }).output({ format: "image/jpeg", quality: 85 })).response().arrayBuffer();
}

/** R2 偶爾會說「請再試一次」：等一下再讀一次。 */
export const readTwice = (env: Env, key: string): Promise<R2ObjectBody | null> =>
  env.MEDIA.get(key).catch(async () => {
    await new Promise((r) => setTimeout(r, 200));
    return env.MEDIA.get(key);
  });

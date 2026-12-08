/**
 * 「文字大頭照」判斷（杜杜龍 2026-12-08：移除文字的大頭照）。
 * 會員的 Google 帳號沒放照片時，Google 會自動給一張「彩色底＋白色名字（或第一個字母）」的圖（例如「玉庭」「C」），
 * 網址和真的照片長得一樣，只能看圖本身：Google 的文字頭像一律是 PNG，整張只有「底色」和「白字」（以及兩者之間的過渡色）。
 * 真的照片是 JPEG；插畫類 PNG 顏色多、四個角不同色，都不會被誤判。判斷失敗（讀不到、格式看不懂）一律當成「不是文字頭像」，照舊顯示。
 * 結果只放記憶體（同一張網址 6 小時內不重抓），不寫進資料庫。
 */

const memo = new Map<string, { v: boolean; until: number }>();

/** 只有 Google 頭像要檢查（中央上傳的頭像是會員自己選的照片）。 */
const isGoogleAvatar = (url: string) => /^https:\/\/lh\d\.googleusercontent\.com\//.test(url);

/** 這張頭像是不是 Google 自動產生的文字頭像（抓 32×32 小圖判斷）。 */
export async function isTextAvatar(url: string | null | undefined): Promise<boolean> {
  if (!url || !isGoogleAvatar(url)) return false;
  const hit = memo.get(url);
  if (hit && hit.until > Date.now()) return hit.v;
  let v = false;
  let ttl = 6 * 3600_000;
  try {
    const small = `${url.replace(/=[a-z0-9-]+$/i, "")}=s32-c`;
    const res = await fetch(small, { signal: AbortSignal.timeout(3000) });
    v = res.ok ? await looksLikeTextAvatar(new Uint8Array(await res.arrayBuffer())) : false;
    if (!res.ok) ttl = 300_000;
  } catch {
    ttl = 300_000;
  }
  if (memo.size > 2000) memo.clear();
  memo.set(url, { v, until: Date.now() + ttl });
  return v;
}

/** 從多張頭像裡拿掉文字頭像（順序不變）。 */
export async function dropTextAvatars(urls: string[]): Promise<string[]> {
  const flags = await Promise.all(urls.map((u) => isTextAvatar(u)));
  return urls.filter((_, i) => !flags[i]);
}

/** 純判斷（不連網，給測試用）：PNG、四角同一個非白底色、幾乎每個點都落在「底色 → 白色」之間，而且真的有白字。 */
export async function looksLikeTextAvatar(png: Uint8Array): Promise<boolean> {
  const img = await decodePng(png).catch(() => null);
  if (!img) return false;
  const { w, h, px } = img;
  const at = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return [px[i], px[i + 1], px[i + 2], px[i + 3]] as const;
  };
  const bg = at(0, 0);
  const near = (a: readonly number[], b: readonly number[], tol: number) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
  if (![at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].every((c) => near(c, bg, 24))) return false;
  const span = [255 - bg[0], 255 - bg[1], 255 - bg[2]];
  if (Math.max(...span) < 60) return false; // 白底（插畫、去背照片）不算
  const ch = [0, 1, 2].filter((k) => span[k] > 30);
  let total = 0;
  let onLine = 0;
  let white = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      if (p[3] < 128) continue;
      total++;
      const t = Math.min(1, Math.max(0, ch.reduce((s, k) => s + (p[k] - bg[k]) / span[k], 0) / ch.length));
      const err = Math.max(...[0, 1, 2].map((k) => Math.abs(p[k] - (bg[k] + t * span[k]))));
      if (err <= 22) onLine++;
      if (t > 0.6) white++;
    }
  }
  if (!total) return false;
  return onLine / total >= 0.97 && white / total >= 0.01 && white / total <= 0.6;
}

/** 很小的 PNG 解碼：只支援 8 位元 RGB／RGBA、不交錯（Google 頭像就是這種）；其他格式回 null。輸出一律 RGBA。 */
async function decodePng(b: Uint8Array): Promise<{ w: number; h: number; px: Uint8Array } | null> {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 33 || sig.some((v, i) => b[i] !== v)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let w = 0;
  let h = 0;
  let depth = 0;
  let type = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  for (let p = 8; p + 8 <= b.length; ) {
    const n = dv.getUint32(p);
    const t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const data = b.subarray(p + 8, p + 8 + n);
    if (t === "IHDR") {
      w = dv.getUint32(p + 8);
      h = dv.getUint32(p + 12);
      depth = b[p + 16];
      type = b[p + 17];
      interlace = b[p + 20];
    } else if (t === "IDAT") idat.push(data);
    else if (t === "IEND") break;
    p += 12 + n;
  }
  if (!w || !h || w > 256 || h > 256 || depth !== 8 || (type !== 2 && type !== 6) || interlace !== 0 || !idat.length) return null;
  const bpp = type === 6 ? 4 : 3;
  const stride = w * bpp;
  const raw = new Uint8Array(await new Response(new Blob(idat as BlobPart[]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  if (raw.length < (stride + 1) * h) return null;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[row + x - bpp] : 0;
      const up = y ? out[row - stride + x] : 0;
      const c = x >= bpp && y ? out[row - stride + x - bpp] : 0;
      const v = raw[src + x];
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = up;
      else if (f === 3) pred = (a + up) >> 1;
      else if (f === 4) {
        const q = a + up - c;
        const pa = Math.abs(q - a);
        const pb = Math.abs(q - up);
        const pc = Math.abs(q - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      } else if (f !== 0) return null;
      out[row + x] = (v + pred) & 255;
    }
  }
  if (bpp === 4) return { w, h, px: out };
  const px = new Uint8Array(w * h * 4);
  for (let i = 0, j = 0; i < out.length; i += 3, j += 4) {
    px[j] = out[i];
    px[j + 1] = out[i + 1];
    px[j + 2] = out[i + 2];
    px[j + 3] = 255;
  }
  return { w, h, px };
}

/**
 * 從截圖找到行動條碼在哪裡（在手機上找，截圖不會傳出去），再把那一塊原封不動裁下來。
 * 只用它的位置，不可以拿認出來的字重畫一個（杜杜龍 2026-12-28）。text 另外存起來，只用來認「掃到這一張是哪一位」。
 * 瀏覽器自己會找就用它的；iPhone 不會，才下載辨識的程式，大小各試一次（太大、太小都會找不到）。一張圖裡有好幾個就選最大的。
 */
import { AM_CARD_MAX } from "@shared/am-card.ts";
import type { Area } from "./read-qr.ts";

type Rect = { x: number; y: number; width: number; height: number };
type Detector = { detect: (src: ImageBitmap) => Promise<{ rawValue: string; boundingBox: Rect }[]> };

const SIDES = [1600, 900, 2600, 500];
/** 條碼外面留一圈白邊，掃的時候才認得到。 */
const MARGIN = 0.1;
const open = (file: Blob): Promise<ImageBitmap | null> => createImageBitmap(file).catch(() => null);

/** 位置用整張圖的幾成表示（x、y＝左上角，w＝寬度），正方形、含白邊、不超出圖。 */
function areaOf(r: Rect, W: number, H: number): Area {
  const side = Math.min(Math.max(r.width, r.height) * (1 + MARGIN * 2), W, H);
  const at = (from: number, size: number, max: number): number => Math.min(Math.max(0, from + size / 2 - side / 2), max - side);
  return { x: at(r.x, r.width, W) / W, y: at(r.y, r.height, H) / H, w: side / W };
}
export async function findQr(file: Blob): Promise<{ text: string; area: Area } | null> {
  const bmp = await open(file);
  if (!bmp) return null;
  const { width: W, height: H } = bmp;
  try {
    const Built = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    const seen = Built ? await Promise.resolve().then(() => new Built({ formats: ["qr_code"] }).detect(bmp)).catch(() => []) : [];
    const big = seen.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0];
    if (big) return { text: big.rawValue, area: areaOf(big.boundingBox, W, H) };
    const jsqr = (await import("jsqr")).default;
    const cv = document.createElement("canvas");
    for (const side of SIDES) {
      const k = Math.min(1, side / Math.max(W, H));
      [cv.width, cv.height] = [Math.round(W * k), Math.round(H * k)];
      const g = cv.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      const got = jsqr(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: "attemptBoth" });
      if (!got) continue;
      const { topLeftCorner: a, topRightCorner: b, bottomLeftCorner: c, bottomRightCorner: d } = got.location;
      const [xs, ys] = [[a, b, c, d].map((p) => p.x / k), [a, b, c, d].map((p) => p.y / k)];
      const [x, y] = [Math.min(...xs), Math.min(...ys)];
      return { text: got.data, area: areaOf({ x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }, W, H) };
    }
    return null;
  } finally {
    bmp.close();
  }
}
/** 已經存好的那張圖裡寫什麼；讀不出來回空字串。 */
export async function textIn(img: string): Promise<string> {
  const [head = "", body = ""] = img.split(",");
  const file = new Blob([Uint8Array.from(atob(body), (x) => x.charCodeAt(0))], { type: /^data:([^;]+)/.exec(head)?.[1] });
  return (await findQr(file).catch(() => null))?.text ?? "";
}
/** 照位置裁下來：一點對一點，不縮放，存成不會失真的格式；大到存不下（用相機翻拍的）才壓一點。area＝null 是整張。 */
export async function cutQr(file: Blob, area: Area | null): Promise<string | null> {
  const bmp = await open(file);
  if (!bmp) return null;
  const { width: W, height: H } = bmp;
  const [x, y] = area ? [Math.round(area.x * W), Math.round(area.y * H)] : [0, 0];
  const [w, h] = area ? [Math.min(Math.round(area.w * W), W - x), Math.min(Math.round(area.w * W), H - y)] : [W, H];
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  cv.getContext("2d")!.drawImage(bmp, x, y, w, h, 0, 0, w, h);
  bmp.close();
  for (const img of [cv.toDataURL("image/png"), ...[0.95, 0.85, 0.7].map((q) => cv.toDataURL("image/jpeg", q))]) if (img.length <= AM_CARD_MAX) return img;
  return null;
}

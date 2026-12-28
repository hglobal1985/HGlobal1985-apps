/**
 * 從截圖認出行動條碼裡的字（在手機上認，截圖不會傳出去）。一張圖裡有好幾個，選最大的那一個。認不出來＝null。
 * 瀏覽器自己會認就用它的；iPhone 不會，才下載辨識的程式，大小各試一次（太大、太小都會認不到）。
 */
type Found = { rawValue: string; boundingBox: { width: number; height: number } };
type Detector = { detect: (src: ImageBitmap) => Promise<Found[]> };

const SIDES = [1600, 900, 2600, 500];
export async function readQr(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  try {
    const Built = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    const seen = Built ? await Promise.resolve().then(() => new Built({ formats: ["qr_code"] }).detect(bmp)).catch(() => []) : [];
    const big = seen.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0]?.rawValue;
    if (big) return big;
    const jsqr = (await import("jsqr")).default;
    const cv = document.createElement("canvas");
    for (const side of SIDES) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      [cv.width, cv.height] = [Math.round(bmp.width * k), Math.round(bmp.height * k)];
      const g = cv.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      g.drawImage(bmp, 0, 0, cv.width, cv.height);
      const got = jsqr(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: "attemptBoth" })?.data;
      if (got) return got;
    }
    return null;
  } finally {
    bmp.close();
  }
}

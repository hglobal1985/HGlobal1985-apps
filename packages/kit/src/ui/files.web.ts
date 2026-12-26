/** 選照片、選檔案、上傳前縮圖（網頁版）。`const [photo] = await pickImages(); await upload("/covers", photo.file);` */
import type { CropBox, Cropped, Picked, PickOptions } from "./files.ts";

export type { CropBox, Cropped, Picked, PickOptions };
export function pickFiles({ many, accept = "", camera }: PickOptions = {}): Promise<Picked[]> {
  return new Promise((ok) => {
    const box = Object.assign(document.createElement("input"), { type: "file", accept, multiple: !!many });
    if (camera) box.capture = camera === "front" ? "user" : "environment";
    box.style.display = "none";
    const end = () => {
      box.remove();
      ok([...(box.files ?? [])].map((file) => wrap(file, file.name)));
    };
    box.addEventListener("change", end, { once: true });
    box.addEventListener("cancel", end, { once: true });
    document.body.append(box);
    box.click();
  });
}
function wrap(file: Blob, name: string, size?: { width: number; height: number }): Picked {
  const uri = URL.createObjectURL(file);
  return { file, name, type: file.type, size: file.size, uri, forget: () => URL.revokeObjectURL(uri), ...size };
}
/** 選照片：自動轉正、縮小（最長邊預設 2000 點），iPhone 的 HEIC 也會變成大家都看得到的格式。 */
export async function pickImages({ many, camera, max = 2000 }: Omit<PickOptions, "accept"> & { max?: number } = {}): Promise<Picked[]> {
  const got = await pickFiles({ many, camera, accept: "image/*" });
  const out: Picked[] = [];
  // 一張一張縮：一張照片攤開來要五十 MB 上下，幾十張一起攤開，iPhone 會把整頁關掉重來。
  for (const p of got) {
    const small = await shrinkImage(p.file, { max });
    p.forget();
    out.push({ ...wrap(small.file, p.name, small), raw: p.file.slice(0, 512 * 1024) });
  }
  return out;
}
/** 讀成可以畫的圖；讀不出來、手機太舊沒有這個功能（iOS 14）＝null。 */
const bitmap = async (file: Blob, how?: ImageBitmapOptions): Promise<ImageBitmap | null> => (typeof createImageBitmap === "function" ? createImageBitmap(file, how).catch(() => null) : null);
export async function shrinkImage(file: Blob, { max = 2000, quality = 0.86 }: { max?: number; quality?: number } = {}): Promise<{ file: Blob; width: number; height: number }> {
  // 會動的圖、向量圖縮了就壞掉，原樣上傳。
  const whole = file.type === "image/gif" || file.type === "image/svg+xml";
  const bmp = await bitmap(file, { imageOrientation: "from-image" });
  if (!bmp) return { file, width: 0, height: 0 };
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const [width, height] = [Math.round(bmp.width * k), Math.round(bmp.height * k)];
  if (whole || (k === 1 && file.size < 600_000 && /jpeg|png|webp/.test(file.type))) return (bmp.close(), { file, width: bmp.width, height: bmp.height });
  const cv = Object.assign(document.createElement("canvas"), { width, height });
  cv.getContext("2d")!.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  // 有透明背景的（標誌）存成 WebP 才留得住透明；其他用 JPEG，每一種手機都打得開。
  const type = /png|webp/.test(file.type) ? "image/webp" : "image/jpeg";
  const out = await new Promise<Blob | null>((r) => cv.toBlob(r, type, quality));
  return { file: out && out.size < file.size ? out : file, width: out && out.size < file.size ? width : bmp.width || width, height };
}
/** 從一張圖剪出一塊；box 給 null＝整張放進去，旁邊用同一張圖的模糊版墊著。 */
export async function cropImage(uri: string, box: CropBox | null, { ratio = 16 / 9, max = 1920, quality = 0.88 }: { ratio?: number; max?: number; quality?: number } = {}): Promise<Cropped> {
  const bmp = await createImageBitmap(await (await fetch(uri)).blob(), { imageOrientation: "from-image" });
  const { width: W, height: H } = bmp;
  // 不把小圖硬放大：剪出來最多就是原本那一塊的大小。
  const width = Math.round(Math.min(max, box ? W * box.w : Math.max(W, H * ratio)));
  const height = Math.round(width / ratio);
  const cv = Object.assign(document.createElement("canvas"), { width, height });
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (box) g.drawImage(bmp, W * box.x, H * box.y, W * box.w, (W * box.w) / ratio, 0, 0, width, height);
  else {
    const fill = Math.max(width / W, height / H) * 1.15;
    const canBlur: boolean = "filter" in g;
    if (canBlur) {
      g.filter = `blur(${Math.round(width / 40)}px) brightness(0.8)`;
      g.drawImage(bmp, (width - W * fill) / 2, (height - H * fill) / 2, W * fill, H * fill);
      g.filter = "none";
    } else {
      // Safari 的畫布沒有模糊：先縮成很小一張再放大，看起來一樣是模糊的；最後蓋一層淡淡的黑。
      const tiny = Object.assign(document.createElement("canvas"), { width: 32, height: Math.max(1, Math.round((32 * H) / W)) });
      const t = tiny.getContext("2d")!;
      t.imageSmoothingQuality = "high";
      t.drawImage(bmp, 0, 0, tiny.width, tiny.height);
      g.drawImage(tiny, (width - W * fill) / 2, (height - H * fill) / 2, W * fill, H * fill);
      g.fillStyle = "rgba(0,0,0,.2)";
      g.fillRect(0, 0, width, height);
    }
    const fit = Math.min(width / W, height / H);
    g.drawImage(bmp, (width - W * fit) / 2, (height - H * fit) / 2, W * fit, H * fit);
  }
  bmp.close();
  const file = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/jpeg", quality));
  if (!file) throw new Error("這張圖剪不出來，請換一張試試");
  return { file, width, height };
}
export async function readPixels(file: Blob): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  const bmp = await bitmap(file);
  if (!bmp) return null;
  const { width, height } = bmp;
  const g = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return { width, height, data: g.getImageData(0, 0, width, height).data };
}

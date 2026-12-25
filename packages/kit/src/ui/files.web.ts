/** 選照片、選檔案、上傳前縮圖（網頁版）。`const [photo] = await pickImages(); await upload("/covers", photo.file);` */
import type { Picked, PickOptions } from "./files.ts";

export type { Picked, PickOptions };
export function pickFiles({ many, accept = "", camera }: PickOptions = {}): Promise<Picked[]> {
  return new Promise((ok) => {
    const box = Object.assign(document.createElement("input"), { type: "file", accept, multiple: !!many });
    if (camera) box.capture = "environment";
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
  return Promise.all(
    got.map(async (p) => {
      const small = await shrinkImage(p.file, { max });
      p.forget();
      return wrap(small.file, p.name, small);
    }),
  );
}
export async function shrinkImage(file: Blob, { max = 2000, quality = 0.86 }: { max?: number; quality?: number } = {}): Promise<{ file: Blob; width: number; height: number }> {
  // 會動的圖、向量圖縮了就壞掉，原樣上傳。
  const whole = file.type === "image/gif" || file.type === "image/svg+xml";
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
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

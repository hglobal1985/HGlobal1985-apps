import { api, apiUpload, resolveUrl } from "@/api/client";
import { compressVideo, videoCompressSupported } from "@/features/uploads/video-compress";

/**
 * Line儲存櫃在網頁上直接上傳（杜杜龍 2026-12-11）：照片交給伺服器依「Line儲存櫃專屬設定」壓縮；
 * 影片先原檔上傳（和 LINE 傳來的一樣標成「待壓縮」），並擷取一格當預覽圖；其他檔案原樣存。
 * 影片壓縮：有編輯權的人在瀏覽器裡依專屬設定的影片規格重新錄製（時間約等於影片長度），壓完比原檔小才換掉。
 */
export type UploadStep = { label: string; pct: number | null };
export const lockerUploadSupported = true;
/** 一次請求能傳的上限（Cloudflare 限制 100MB，留一點空間）。 */
const REQUEST_MAX_MB = 95;

export function pickLockerFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const el = document.createElement("input");
    el.type = "file";
    el.multiple = true;
    el.style.display = "none";
    let done = false;
    const finish = (fs: File[]) => {
      if (done) return;
      done = true;
      el.remove();
      resolve(fs);
    };
    el.addEventListener("change", () => finish(Array.from(el.files ?? [])));
    el.addEventListener("cancel", () => finish([]));
    document.body.appendChild(el);
    el.click();
  });
}

/** 影片的尺寸、長度與一格預覽圖（讀不到就都給空的，不擋上傳）。 */
async function probe(file: Blob): Promise<{ w: number; h: number; dur: number; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    await new Promise<void>((ok, bad) => {
      v.onloadedmetadata = () => ok();
      v.onerror = () => bad(Error("讀不到影片"));
      v.src = url;
      setTimeout(() => bad(Error("讀取影片逾時")), 8000);
    });
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
    await new Promise<void>((r) => {
      v.onseeked = () => r();
      setTimeout(r, 1500);
    });
    const s = Math.min(1, 640 / Math.max(1, v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(v.videoWidth * s));
    c.height = Math.max(2, Math.round(v.videoHeight * s));
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const poster = await new Promise<Blob | null>((r) => c.toBlob((b) => r(b), "image/jpeg", 0.8));
    return { w: v.videoWidth, h: v.videoHeight, dur: Number.isFinite(v.duration) ? Math.round(v.duration) : 0, poster };
  } catch {
    return { w: 0, h: 0, dur: 0, poster: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadLockerFiles(owner: string, folderId: string, files: File[], maxMb: number, onStep: (s: UploadStep | null) => void): Promise<{ ok: number; errors: string[] }> {
  let ok = 0;
  const errors: string[] = [];
  const limit = Math.min(maxMb, REQUEST_MAX_MB);
  for (let i = 0; i < files.length; i++) {
    const f = files[i]!;
    const tag = files.length > 1 ? `（${i + 1}/${files.length}）` : "";
    try {
      if (f.size > limit * 1024 * 1024) throw Error(`「${f.name}」超過 ${limit}MB，網頁一次傳不了這麼大；可以改用 LINE 傳給官方帳號`);
      const isVideo = f.type.startsWith("video/");
      const info = isVideo ? await probe(f) : { w: 0, h: 0, dur: 0, poster: null };
      onStep({ label: `上傳中${tag}：${f.name}`, pct: 0 });
      const q = `owner=${encodeURIComponent(owner)}&folder=${encodeURIComponent(folderId)}&name=${encodeURIComponent(f.name)}&type=${encodeURIComponent(f.type)}&w=${info.w}&h=${info.h}&dur=${info.dur}`;
      const up = await apiUpload<{ id: string | null }>("PUT", `/locker/upload?${q}`, f, (p) => onStep({ label: `上傳中${tag}：${f.name}`, pct: p }));
      if (up.id && info.poster) await api("PUT", `/locker/items/${up.id}/thumb`, info.poster).catch(() => undefined);
      ok++;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  onStep(null);
  return { ok, errors };
}

export const lockerCompressSupported = () => videoCompressSupported();

/** 把一支「待壓縮」的影片下載回瀏覽器、依規格重新錄製、換掉原檔。壓完沒有比較小就保留原檔（只把標記拿掉）。 */
export async function compressLockerVideo(item: { id: string; url: string; name: string; bytes: number }, spec: { maxHeight: number; kbps: number; fps: number }, onStep: (s: UploadStep | null) => void): Promise<"done" | "skipped"> {
  try {
    onStep({ label: "下載影片中…", pct: null });
    const res = await fetch(resolveUrl(item.url));
    if (!res.ok) throw Error("讀不到這支影片");
    const blob = await res.blob();
    const file = new File([blob], item.name, { type: blob.type || "video/mp4" });
    onStep({ label: "壓縮影片中（時間約等於影片長度，請不要離開這一頁）", pct: 0 });
    const r = await compressVideo(file, { ...spec, maxMb: 100000, maxSec: 100000 }, (p) => onStep({ label: "壓縮影片中（時間約等於影片長度，請不要離開這一頁）", pct: p }));
    if (r.blob.size >= blob.size * 0.95 || r.blob.size > REQUEST_MAX_MB * 1024 * 1024) {
      await api("PUT", `/locker/items/${item.id}/replace?skip=1`);
      return "skipped";
    }
    onStep({ label: "上傳壓縮後的影片", pct: 0 });
    await apiUpload("PUT", `/locker/items/${item.id}/replace?w=${r.width}&h=${r.height}&dur=${Math.round(r.durationSec)}&type=${encodeURIComponent(r.type.split(";")[0]!)}`, r.blob, (p) => onStep({ label: "上傳壓縮後的影片", pct: p }));
    if (r.poster) await api("PUT", `/locker/items/${item.id}/thumb`, r.poster).catch(() => undefined);
    return "done";
  } finally {
    onStep(null);
  }
}

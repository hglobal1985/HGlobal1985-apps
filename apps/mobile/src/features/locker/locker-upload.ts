/** Line儲存櫃的上傳與影片壓縮（App 版還沒有；網頁版在 locker-upload.web.ts）。 */
export type UploadStep = { label: string; pct: number | null };
export const lockerUploadSupported = false;
export function pickLockerFiles(): Promise<File[]> {
  return Promise.resolve([]);
}
export async function uploadLockerFiles(_owner: string, _folderId: string, _files: File[], _maxMb: number, _onStep: (s: UploadStep | null) => void): Promise<{ ok: number; errors: string[] }> {
  return { ok: 0, errors: ["請用網頁版上傳"] };
}
export const lockerCompressSupported = () => false;
export async function compressLockerVideo(_item: { id: string; url: string; name: string; bytes: number }, _spec: { maxHeight: number; kbps: number; fps: number }, _onStep: (s: UploadStep | null) => void): Promise<"done" | "skipped"> {
  throw Error("請用電腦或手機的 Chrome 瀏覽器壓縮影片");
}

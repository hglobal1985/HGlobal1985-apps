/** Line儲存櫃的上傳（App 版還沒有；網頁版在 locker-upload.web.ts）。 */
export type UploadStep = { label: string; pct: number | null };
export const lockerUploadSupported = false;
export function pickLockerFiles(): Promise<File[]> {
  return Promise.resolve([]);
}
export async function uploadLockerFiles(_owner: string, _folderId: string, _files: File[], _maxMb: number, _onStep: (s: UploadStep | null) => void, _level = "team", _rule?: object, _reuse = false, _signal?: AbortSignal): Promise<{ ok: number; errors: string[]; /** 存好的檔案編號（更換檔案用）。 */ ids: string[] }> {
  return { ok: 0, errors: ["請用網頁版上傳"], ids: [] };
}

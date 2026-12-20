/** App 版的替身：封面只有網頁版做得出來（見 file-cover.web.ts）。 */
export type CoverInfo = { cover: Blob | null; width: number; height: number; durationSec: number; pages: number };
export async function coverOf(_file: File): Promise<CoverInfo> {
  return { cover: null, width: 0, height: 0, durationSec: 0, pages: 0 };
}
export type ByteSrc = { size: number; read(start: number, end: number): Promise<Blob> };
export function remoteSrc(_url: string, size: number): ByteSrc {
  return { size, read: async () => new Blob([]) };
}
export async function coverFrom(_src: ByteSrc, _name: string, _mime: string, _url?: string, _text = true): Promise<CoverInfo> {
  return { cover: null, width: 0, height: 0, durationSec: 0, pages: 0 };
}

import type { ReactNode } from "react";

/** App 內看 PDF 只有網頁版有（手機 App 版之後再做）；這裡是空的替身。 */
export const isPdfItem = (it: { name: string; mime?: string }) => /\.(pdf|ai)$/i.test(it.name) || it.mime === "application/pdf";
export function PdfFirstPage(_p: { url: string; fallback: ReactNode }) {
  return <>{_p.fallback}</>;
}
export function PdfViewer(_p: { url: string; title: string; onClose: () => void; extra?: ReactNode }) {
  return null;
}
/** 網頁版才畫得出 PDF 封面；App 版回空的。 */
export async function pdfCoverOf(_file: Blob): Promise<{ cover: Blob | null; pages: number }> {
  return { cover: null, pages: 0 };
}
export async function pdfCoverAt(_url: string): Promise<{ cover: Blob | null; pages: number }> {
  return { cover: null, pages: 0 };
}
export async function pdfTextOf(_file: Blob, _maxPages: number, _maxChars: number): Promise<string[]> {
  return [];
}

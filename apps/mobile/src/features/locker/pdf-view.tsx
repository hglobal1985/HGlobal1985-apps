import type { ReactNode } from "react";

/** App 內看 PDF 只有網頁版有（手機 App 版之後再做）；這裡是空的替身。 */
export const isPdfItem = (it: { name: string; mime?: string }) => /\.(pdf|ai)$/i.test(it.name) || it.mime === "application/pdf";
export function PdfFirstPage(_p: { url: string; fallback: ReactNode }) {
  return <>{_p.fallback}</>;
}
export function PdfViewer(_p: { url: string; title: string; onClose: () => void }) {
  return null;
}
export const isOfficeItem = (it: { name: string }) => /\.(docx?|pptx?|xlsx?)$/i.test(it.name);
export function OfficePreview(_p: { url: string; name: string }) {
  return null;
}
export function OfficeViewer(_p: { url: string; title: string; onClose: () => void }) {
  return null;
}
export const officeLimitMb = (it: { name: string }) => (/\.xlsx?$/i.test(it.name) ? 5 : 10);
export const officeTooBig = (it: { name: string; bytes?: number | null }) => (it.bytes ?? 0) > officeLimitMb(it) * 1024 * 1024;

/** App 內看 Word／PPT／Excel 只有網頁版有；這裡是手機 App 版的空替身。 */
import type { ReactNode } from "react";
export type OfficeItem = { name: string; bytes?: number | null };
export const isOfficeItem = (it: { name: string }) => /\.(docx?|pptx?|xlsx?)$/i.test(it.name);
export const officeOff = (_it: OfficeItem): string | undefined => undefined;
export const officeAutoPreview = (_it: OfficeItem) => false;
export function OfficePreview(_p: { url: string; name: string }) {
  return null;
}
export function OfficeViewer(_p: { url: string; title: string; onClose: () => void; extra?: ReactNode }) {
  return null;
}

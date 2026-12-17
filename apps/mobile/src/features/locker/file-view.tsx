import type { ReactNode } from "react";

/** SVG 向量圖、壓縮檔清單的 App 內預覽只有網頁版有；這裡是空的替身。 */
export const isSvgItem = (it: { name: string }) => /\.svg$/i.test(it.name);
export const isZipItem = (it: { name: string }) => /\.zip$/i.test(it.name);
export function SvgPreview(_p: { url: string; fallback: ReactNode }) {
  return <>{_p.fallback}</>;
}
export function SvgViewer(_p: { url: string; title: string; onClose: () => void }) {
  return null;
}
export function ZipPreview(_p: { url: string; fallback: ReactNode }) {
  return <>{_p.fallback}</>;
}
export function ZipViewer(_p: { url: string; title: string; onClose: () => void }) {
  return null;
}

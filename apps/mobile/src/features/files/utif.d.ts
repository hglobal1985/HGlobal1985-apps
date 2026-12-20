/** utif（TIFF 解讀，MIT）：只宣告封面用到的三個函式（杜杜龍 2026-12-19 .tif 封面）。 */
declare module "utif" {
  type Ifd = { width: number; height: number; [k: string]: unknown };
  const UTIF: { decode(buf: ArrayBuffer): Ifd[]; decodeImage(buf: ArrayBuffer, ifd: Ifd): void; toRGBA8(ifd: Ifd): Uint8Array };
  export default UTIF;
}

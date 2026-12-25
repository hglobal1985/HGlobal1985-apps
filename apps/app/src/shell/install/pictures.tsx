/** 「加入主畫面」教學的圖：只有網頁會用到（pictures.web.tsx）。 */
export type PicKind = "ipad-bar" | "iphone-bar" | "iphone-menu" | "share" | "add" | "home";
export default function Picture(_: { kind: PicKind; name: string }) {
  return null;
}

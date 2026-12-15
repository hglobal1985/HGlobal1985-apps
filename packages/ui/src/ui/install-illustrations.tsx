/** 「加入主畫面」教學插圖：iOS／Android App 不需要（只有網頁會顯示安裝教學），畫圖在 install-illustrations.web.tsx。 */
export type InstallIllKind = "ipad-bar" | "iphone-bar" | "iphone-menu" | "share" | "add" | "home";

export function InstallIllustration(_: { kind: InstallIllKind; name: string }) {
  return null;
}

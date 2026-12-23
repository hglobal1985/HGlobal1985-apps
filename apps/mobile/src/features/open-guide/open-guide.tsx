/** 引導頁只有網頁版才會出現（open-guide.web.tsx）；安裝版 App 沒有「內建瀏覽器」這件事。 */
export function OpenGuide(_: { garden?: string; look?: "light" | "dark"; demo?: boolean }) {
  return null;
}

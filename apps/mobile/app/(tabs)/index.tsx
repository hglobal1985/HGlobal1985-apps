import { ReelsScreen } from "@/features/reels/reels-screen";

/** 「影片來源測試」的短影音試播共用這一頁的零件（原因見 reels-screen.tsx 最下方）。 */
export { reelKit } from "@/features/reels/reels-screen";

/**
 * 首頁＝短影音（杜杜龍 2026-12-21，取代原本的標題、個人資訊卡、公告跑馬燈、繼續學習、推薦課程；規則見 docs/rules/reels-home.md）。
 * 超派、至尊模式都一樣。寰宇 logo＋標題動畫搬到設定頁最上方；個人資訊卡留在「我」頁。
 */
export default function HomeRoute() {
  return <ReelsScreen />;
}

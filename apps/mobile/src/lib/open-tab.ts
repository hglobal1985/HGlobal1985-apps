import { router, type Href } from "expo-router";

/**
 * 前往底部主選單的分頁（短影音、搜尋、課程、我、聊天、設定）一律用這個（杜杜龍 2026-12-23，規則見 docs/rules/layout-responsive.md「底部分頁只留一份」）。
 *
 * 以前從課程頁按「短影音」是 router.navigate("/")：導覽套件會在課程頁上面「再疊一整份」分頁（六個分頁頁面全部重來），
 * 舊的那份還留在後面。進出三次就有三份短影音同時抓推薦、開播放器，iPhone 能同時開的影片很少，後來的就一直轉瓢蟲。
 * dangerouslySingular＝同一頁已經在堆疊裡就把它叫回最上面，不再疊新的：短影音停在剛才那一支、課程頁停在剛才的位置；
 * 瀏覽器的「上一頁」照舊回到剛才那一頁。
 * 只能配 navigate：配 push 時導覽套件會少記一筆瀏覽紀錄，按上一頁會跳過頭。
 */
export function openTab(href: Href): void {
  router.navigate(href, { dangerouslySingular: true });
}

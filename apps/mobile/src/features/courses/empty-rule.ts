/**
 * 「沒有內容就不顯示，只有編輯模式才顯示」的唯一判斷（杜杜龍 2026-12-22 永久；取代 2026-11-24「管理員看得到、淡化」）。
 * 所有人（包含超級管理員）平常瀏覽都看不到空的區塊與空的卡片；按右上角「編輯」才會出現（淡化），才能新增內容。
 */

/** 上拉選單要列的區塊：教材數加照片數是 0 的一律不列（不分免費付費、不分身分）。 */
export const shownBlocks = <B extends { count: number }>(course: { blocks: B[] }): B[] => course.blocks.filter((b) => b.count > 0);

/**
 * 空的卡片（系列的上拉選單、系列頁）要不要藏起來。例外照舊列出，不然學員會看不到可以報名的場次：
 * 有原價的課程（2026-11-24）、還沒開始的課程（2026-12-04，教材還沒上傳是正常的）。
 */
export const hideEmptyCard = (course: { paid: boolean; materialCount: number }, upcoming: boolean): boolean => course.materialCount === 0 && !course.paid && !upcoming;

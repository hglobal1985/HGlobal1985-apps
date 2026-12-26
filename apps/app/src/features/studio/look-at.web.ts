/** 打開時捲到某一堂：從課程頁按「編輯」，要停在剛剛看的地方。 */
export const lookAt = (lesson: string): void => document.querySelector(`[data-slot="l:${CSS.escape(lesson)}"]`)?.scrollIntoView({ block: "center" });

/** 中心頁誰可以傳、誰可以改。單獨一個檔案：相簿、LINE、雲端檔案也要問，才不會互相抓來抓去。 */
import type { Reach } from "../catalog/access.ts";

/** 傳照片、上架活動海報：能改中心頁的人，加上這個中心的每一位小編（杜杜龍 2026-12-28：小編預設就能傳）。 */
export const canAddPhoto = (r: Reach, unit: string): boolean => canEditCenter(r, unit) || r.editor?.unit === unit;
/** 可以換課表、海報、封面、地址、刪照片：總部全部；會長、主編、音控管自己中心；小編要有「改別人的」。 */
export const canEditCenter = (r: Reach, unit: string): boolean => r.all || r.unit === unit || (r.editor?.unit === unit && r.editor.editOthers);

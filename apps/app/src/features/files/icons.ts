/** 每一種檔案的圖示和顏色：編輯畫面、課程頁、檔案庫、聊天都用這一份。 */
import type { Tint } from "@kit/theme";
import type { IconName } from "@kit/ui";

const FILE_ICON: Record<string, [IconName, Tint]> = {
  pdf: ["ph-file-pdf-fill", "red"], word: ["ph-file-doc-fill", "blue"], ppt: ["ph-file-ppt-fill", "orange"], excel: ["ph-file-xls-fill", "green"], zip: ["ph-archive-bold", "gray"], image: ["ph-image-bold", "teal"],
  text: ["ph-file-text-fill", "gray"], audio: ["ph-speaker-high-fill", "purple"], video: ["ph-film-strip-fill", "red"], file: ["ph-file-fill", "gray"], web: ["ph-link-bold", "blue"], canva: ["ph-presentation-chart-fill", "purple"],
  google_slides: ["ph-presentation-chart-fill", "orange"], google_docs: ["ph-file-text-fill", "blue"], google_sheets: ["ph-table-fill", "green"], google_forms: ["ph-list-bullets-bold", "purple"], google_drive: ["ph-folder-open-fill", "blue"],
  youtube: ["ph-youtube-logo-fill", "red"], ganjing: ["ph-film-strip-fill", "teal"], vimeo: ["ph-film-strip-fill", "blue"], facebook: ["ph-facebook-logo-fill", "blue"], instagram: ["ph-instagram-logo-fill", "purple"], wechat: ["logo-wechat", "green"], ishare: ["ph-share-network-fill", "green"], amway_learn: ["ph-student-fill", "blue"], notion: ["ph-notebook-fill", "gray"],
};
export const fileIcon = (type: string): [IconName, Tint] => FILE_ICON[type] ?? ["ph-link-bold", "blue"];

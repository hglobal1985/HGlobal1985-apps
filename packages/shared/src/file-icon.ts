/** 每一種檔案的圖示和顏色：編輯畫面、課程頁（App 和伺服器先畫的）、檔案庫、聊天都用這一份。圖示名稱照 packages/kit 的圖示庫，顏色照 tokens.ts 的 tints。 */
export const FILE_ICON = {
  pdf: ["ph-file-pdf-fill", "red"], word: ["ph-file-doc-fill", "blue"], ppt: ["ph-file-ppt-fill", "orange"], excel: ["ph-file-xls-fill", "green"], zip: ["ph-archive-bold", "gray"], image: ["ph-image-bold", "teal"],
  text: ["ph-file-text-fill", "gray"], audio: ["ph-speaker-high-fill", "purple"], video: ["ph-film-strip-fill", "red"], file: ["ph-file-fill", "gray"], web: ["ph-link-bold", "blue"], canva: ["ph-presentation-chart-fill", "purple"],
  google_slides: ["ph-presentation-chart-fill", "orange"], google_docs: ["ph-file-text-fill", "blue"], google_sheets: ["ph-table-fill", "green"], google_forms: ["ph-list-bullets-bold", "purple"], google_drive: ["ph-folder-open-fill", "blue"],
  youtube: ["ph-youtube-logo-fill", "red"], ganjing: ["ph-film-strip-fill", "teal"], vimeo: ["ph-film-strip-fill", "blue"], facebook: ["ph-facebook-logo-fill", "blue"], instagram: ["ph-instagram-logo-fill", "purple"], wechat: ["logo-wechat", "green"], ishare: ["ph-share-network-fill", "green"], amway_learn: ["ph-student-fill", "blue"], notion: ["ph-notebook-fill", "gray"],
} as const;
type Row = (typeof FILE_ICON)[keyof typeof FILE_ICON];
export type FileIcon = readonly [Row[0], Row[1]];
export const fileIcon = (type: string): FileIcon => (FILE_ICON as Record<string, FileIcon>)[type] ?? FILE_ICON.web;

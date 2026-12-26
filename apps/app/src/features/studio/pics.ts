/** 編輯畫面上的圖：從內容裡的鑰匙換成網址（和網站上顯示的順位一樣）；沒有圖的用檔案種類的圖示。 */
import type { IconName } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import { sameStill, stillSrc } from "@shared/still.ts";
import type { CourseFields, LessonDoc, MediaInfo } from "@shared/studio.ts";
import type { Tint } from "@kit/theme";

export const picOf = (key: string): string => `/api/v2/media/pub?k=${encodeURIComponent(key)}`;

/** 課程封面：自己的封面 → 系列的封面 → 自己的海報取一塊；都沒有＝null（網站上會用文字封面）。封面圖存的時候已經裁好了。 */
export const coursePic = (c: Pick<CourseFields, "cover" | "rect" | "edm" | "viewY">, series: Pic | null): Pic | null =>
  c.cover ? { src: picOf(c.cover) } : (series ?? (c.edm ? { src: picOf(c.edm), y: c.viewY, ...(c.rect ? { rect: c.rect } : {}) } : null));

/** 教材的圖：自己上傳的 → 抓好的那一格 → 影片的封面。剛換過影片或秒數的還沒抓，先用影片的封面。 */
export function lessonPic(l: LessonDoc, m: MediaInfo | undefined): string | null {
  if (l.cover) return picOf(l.cover);
  const want = m && stillSrc({ type: m.type, ref: m.ref, start: l.start, end: l.end, thumbSec: l.thumbSec, aiSec: l.sys?.aiSec ?? null });
  if (l.sys?.still && sameStill(want ?? null, l.sys.stillSrc)) return picOf(l.sys.still);
  if (m?.poster) return m.poster;
  return m?.type === "youtube" ? `https://i.ytimg.com/vi/${m.ref}/hqdefault.jpg` : null;
}

const FILE_ICON: Record<string, [IconName, Tint]> = {
  pdf: ["ph-file-pdf-fill", "red"], word: ["ph-file-doc-fill", "blue"], ppt: ["ph-file-ppt-fill", "orange"], excel: ["ph-file-xls-fill", "green"], zip: ["ph-archive-bold", "gray"], image: ["ph-image-bold", "teal"],
  text: ["ph-file-text-fill", "gray"], audio: ["ph-speaker-high-fill", "purple"], video: ["ph-film-strip-fill", "red"], file: ["ph-file-fill", "gray"], web: ["ph-link-bold", "blue"], canva: ["ph-presentation-chart-fill", "purple"],
  google_slides: ["ph-presentation-chart-fill", "orange"], google_docs: ["ph-file-text-fill", "blue"], google_sheets: ["ph-table-fill", "green"], google_forms: ["ph-list-bullets-bold", "purple"], google_drive: ["ph-folder-open-fill", "blue"],
  youtube: ["ph-youtube-logo-fill", "red"], ganjing: ["ph-film-strip-fill", "teal"], vimeo: ["ph-film-strip-fill", "blue"], facebook: ["ph-facebook-logo-fill", "blue"], instagram: ["ph-instagram-logo-fill", "purple"], wechat: ["logo-wechat", "green"], ishare: ["ph-share-network-fill", "green"], amway_learn: ["ph-student-fill", "blue"], notion: ["ph-notebook-fill", "gray"],
};
export const fileIcon = (type: string): [IconName, Tint] => FILE_ICON[type] ?? ["ph-link-bold", "blue"];
export const lessonIcon = (l: LessonDoc, m: MediaInfo | undefined): [IconName, Tint] => (m?.type === "audio" ? ["ph-speaker-high-fill", "purple"] : l.media ? ["ph-film-strip-fill", "teal"] : fileIcon((l.files.find((f) => f.main) ?? l.files[0])?.type ?? "file"));

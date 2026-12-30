/** 編輯畫面上的圖：從內容裡的鑰匙換成網址（和網站上顯示的順位一樣）；沒有圖的用檔案種類的圖示。 */
import type { IconName } from "@kit/ui";
import { fileIcon } from "../files/icons.ts";
export { fileIcon };
import type { Pic } from "@shared/content.ts";
import { sameStill, stillSrc } from "@shared/still.ts";
import type { CourseFields, LessonDoc, MediaInfo } from "@shared/studio.ts";
import type { Tint } from "@kit/theme";

export const picOf = (key: string): string => `/api/v2/media/pub?k=${encodeURIComponent(key)}`;

/** 課程封面：自己的封面 → 系列的封面 → 自己的海報取一塊；都沒有＝null（網站上會用文字封面）。封面圖存的時候已經裁好了。 */
export const coursePic = (c: Pick<CourseFields, "cover" | "rect" | "edm" | "viewY">, series: Pic | null): Pic | null =>
  c.cover ? { src: picOf(c.cover) } : (series ?? (c.edm ? { src: picOf(c.edm), y: c.viewY, ...(c.rect ? { rect: c.rect } : {}) } : null));

/** 教材的圖：自己上傳的 → 抓好的那一格 → 影片的封面。人指定了某一秒、還沒抓好的回 null：不可以拿別的畫面給他看，會以為選錯了（杜杜龍 2026-12-29）。 */
export function lessonPic(l: LessonDoc, m: MediaInfo | undefined): string | null {
  if (l.cover) return picOf(l.cover);
  const want = m && stillSrc({ type: m.type, ref: m.ref, start: l.start, end: l.end, thumbSec: l.thumbSec, aiSec: l.sys?.aiSec ?? null });
  if (l.sys?.still && sameStill(want ?? null, l.sys.stillSrc)) return picOf(l.sys.still);
  if (l.thumbSec !== null && want) return null;
  if (m?.poster) return m.poster;
  return m?.type === "youtube" ? `https://i.ytimg.com/vi/${m.ref}/hqdefault.jpg` : null;
}

export const lessonIcon = (l: LessonDoc, m: MediaInfo | undefined): [IconName, Tint] => (m?.type === "audio" ? ["ph-speaker-high-fill", "purple"] : l.media ? ["ph-film-strip-fill", "teal"] : fileIcon((l.files.find((f) => f.main) ?? l.files[0])?.type ?? "file"));

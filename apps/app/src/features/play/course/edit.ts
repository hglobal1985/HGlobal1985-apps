/** 課程頁的「編輯」：打開編輯畫面，停在剛剛看到的那一堂。 */
import { withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { seenLesson } from "./seen";

export const goEdit = (href: string): void => go(withQuery(href, { at: seenLesson() ?? undefined }));

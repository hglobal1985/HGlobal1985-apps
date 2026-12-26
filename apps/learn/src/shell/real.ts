/**
 * 首頁、課程頁：App 還在下載時先畫出真的內容（長相在 apps/app/stage/view/real，資料就是塞給 App 的那一份）。
 * 畫不出來（資料少一塊、格式變了）就留著灰色骨架，不可以讓整頁打不開。
 */
import type { CoursePage } from "../../../../packages/shared/src/watch/course.ts";
import type { HomePage } from "../../../../packages/shared/src/walk/home.ts";
import type { JoinPage } from "../../../../packages/shared/src/walk/order.ts";
import { COURSE_CSS, HOME_CSS, REAL_CSS } from "../../../app/stage/view/real/css.ts";
import { realCourse } from "../../../app/stage/view/real/course.ts";
import { realHome } from "../../../app/stage/view/real/home.ts";
import { type At, runNow, twDay } from "../shared.ts";
import { type BootData, type ShellAssets, whoOf } from "./types.ts";

type Ask = { path: string; search: string; at: At | null; boot: BootData | null; assets: Pick<ShellAssets, "icons">; ua: string; ms: number };
export function realOf({ path, search, at, boot, assets, ua, ms }: Ask, wrong: (e: unknown) => void): string {
  if (!boot) return "";
  const who = whoOf(boot);
  const styled = (css: string, html: string) => `<style>${(REAL_CSS + css).replace(/\n/g, "")}</style>${html}`;
  try {
    const d = { icons: assets.icons ?? {}, ios: /iPhone|iPad|iPod|Macintosh/.test(ua), today: twDay(ms), tags: boot.front.ribbons, guest: who === "guest", unknown: who === "unknown", skin: runNow(boot.festivals ?? [], ms)?.skin };
    const home = path === "/home" ? (boot.data["/home"] as HomePage | undefined) : undefined;
    if (home) return styled(HOME_CSS, realHome(home, d));
    const course = at?.kind === "course" ? (boot.data[`/courses/${at.id}`] as CoursePage | undefined) : undefined;
    return course ? styled(COURSE_CSS, realCourse(course, { ...d, search, join: boot.data[`/courses/${course.card.id}/join`] as JoinPage | undefined })) : "";
  } catch (e) {
    wrong(e);
    return "";
  }
}

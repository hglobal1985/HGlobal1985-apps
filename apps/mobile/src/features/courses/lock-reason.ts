import type { CourseSummary } from "@/api/client";

/**
 * 縮圖鎖頭下方的字（杜杜龍 2026-12-08）：只有兩種——免費（含限時免費）＝「免費解鎖」，其他＝「付費解鎖」。
 * 詳細原因（要登入、獎銜不符…）點下去時才用 `lockReason` 以一句話提示。
 */
export function unlockLabel(course: Pick<CourseSummary, "free" | "freeNow">): string {
  return course.free || course.freeNow ? "免費解鎖" : "付費解鎖";
}

/** 沒有權限時要顯示的原因（與伺服器 lockStateOf 的文字一致）：沒登入／獎銜不符／要先報名。 */
export function lockReason(course: CourseSummary, loggedIn: boolean): string {
  if (!loggedIn) return "登入並符合獎銜才能使用";
  if (!course.eligible && course.minRank && course.minRank.code !== "none") return `獎銜不符，目前無法使用（限${course.minRank.name}獎銜以上${course.allowPresident ? "，會長也可" : ""}）`;
  return "報名後才能使用";
}

/** 這門課現在能不能直接看（列表章節模式、搜尋結果、「我」頁已完成共用同一份，杜杜龍 2026-12-08）。 */
export function canWatchCourse(course: CourseSummary, isAdmin: boolean): boolean {
  return (isAdmin && course.isList) || course.enrollment === "opened" || (course.isPublic && course.isList) || !!course.watchFree;
}

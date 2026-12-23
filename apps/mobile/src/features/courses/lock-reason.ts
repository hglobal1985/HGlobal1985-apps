import { GATE_GUEST_TEXT, UPGRADING_MSG, type CourseSummary } from "@/api/client";

/**
 * 縮圖鎖頭下方的字（杜杜龍 2026-12-08）：只有兩種——免費（含限時免費）＝「免費解鎖」，其他＝「付費解鎖」。
 * 詳細原因（要登入、獎銜不符…）點下去時才用 `lockReason` 以一句話提示。
 */
export function unlockLabel(course: Pick<CourseSummary, "free" | "freeNow" | "gateLines">): string {
  // 非寰宇限制（杜杜龍 2026-12-16）：鎖頭下方寫短字，點下去再用 lockReason 顯示完整原因。
  if (course.gateLines?.length) return course.gateLines[0] === GATE_GUEST_TEXT ? "請先登入" : "寰宇限定";
  return course.free || course.freeNow ? "免費解鎖" : "付費解鎖";
}

/** 沒有權限時要顯示的原因（與伺服器 lockStateOf 的文字一致）：沒登入／獎銜不符／要先報名。 */
export function lockReason(course: CourseSummary, loggedIn: boolean): string {
  if (course.gateLines?.length) return course.gateLines[0]; // 非寰宇限制最優先：「請先註冊登入」／「本內容只限寰宇夥伴瀏覽」
  if (!loggedIn) return "登入並符合獎銜才能使用";
  if (!course.eligible && course.eligibleUnsure) return UPGRADING_MSG; // 會員中心這次沒有回答：還不知道符不符合，不可以說「獎銜不符」
  if (!course.eligible && course.minRank && course.minRank.code !== "none") return `獎銜不符，目前無法使用（限${course.minRank.name}獎銜以上${course.allowPresident ? "，會長也可" : ""}）`;
  return "報名後才能使用";
}

/** 這門課現在能不能直接看（列表章節模式、搜尋結果、「我」頁已完成共用同一份，杜杜龍 2026-12-08）。 */
export function canWatchCourse(course: CourseSummary, isAdmin: boolean): boolean {
  if (course.gateLines?.length) return false;
  return (isAdmin && course.isList) || course.enrollment === "opened" || (course.isPublic && course.isList) || !!course.watchFree;
}

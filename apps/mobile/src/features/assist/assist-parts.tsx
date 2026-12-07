import type { AssistScopeType } from "@/api/client";
import { centerTitle } from "@/features/format";

/**
 * 會員資料協助窗口共用元件（杜杜龍 2026-12-08；中央串接指令 2026-12-09.1，三、17）：會員資料面板、代改面板、範圍名稱。
 * 「我負責的會員」與「協助窗口管理」兩頁都用這裡；資料只即時向中央讀、不保存。誰能看、能改全由中央判斷，畫面不自己猜。
 */
export const SCOPE_LABEL: Record<AssistScopeType, string> = { center: "中心", upline_diamond: "上手鑽石", upline_platinum: "上手白金", after_meeting_group: "會後會小組白金領導人", member: "個別會員" };
export const scopeText = (s: { type: AssistScopeType; label: string }) => (s.type === "member" ? `個別會員：${s.label}` : `${SCOPE_LABEL[s.type]}：${s.type === "center" ? centerTitle(s.label) : s.label}`);
/** 加入中央的日期（只取年月日）。 */
export const joinedText = (iso: string | null) => (iso ? iso.slice(0, 10).replaceAll("-", "/") : "");
/** 協助修改面板在 assist-edit.tsx（杜杜龍 2026-12-07：一頁塞完、不可上下捲動）。 */
export { AssistEditSheet } from "@/features/assist/assist-edit";

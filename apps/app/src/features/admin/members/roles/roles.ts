/** 八種職務：各自可以做什麼。畫面上的說明和「誰能做什麼」總表都讀這一份。 */
import { ROLE_CODES, type RoleCode } from "@shared/member.ts";

export const isHqRole = (r: RoleCode): boolean => r === "super_admin" || r === "secretary";
export const ROLE_SAY: Record<RoleCode, string> = {
  super_admin: "什麼都可以做，也只有他能指派超級管理員和總部秘書",
  secretary: "審核全部中心、改會員資料、停用帳號、指派中心的職務",
  reviewer: "審核自己中心送來的中心和獎銜，幫自己中心的會員改資料",
  president: "審核自己中心，管自己中心的課程，看得到全部會員",
  course: "看自己中心的會員、收到課務的通知",
  sound: "管自己中心的課程和教材，看自己中心的會員",
  ticket: "看自己中心的會員、收到票務的通知",
  activity: "看自己中心的會員、收到活動的通知",
};
export const ROLE_LIST = ROLE_CODES;

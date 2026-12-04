/** 寰宇繳作業系統 API 共用核心的總入口（2026-12-04 依功能拆到 core/*.ts：base 基礎、access 權限、views 資料轉換、notify 通知推播、activity 作業與交件、people 人員分組、grading 批改、router 路由表）。舊的 import 不用改；新函式放進對應的 core 檔並 export。 */

/**
 * 寰宇繳作業系統 API（/api/…）。每個請求都在這裡驗證身分與權限；前端隱藏按鈕不算權限控制。
 * 權限：
 * - 助教＝中央超級管理員，或在這個活動被設為 manager 的人。
 * - 班主任＝助教，或在這個活動被設為 teacher 的人。只有班主任能評分。
 * - 組長：看自己這組全部（含分數）、確認或退回組員作業、留言、編自己這組；不能評分、不能指定組長。
 * - 學員：交自己的作業；看同組已送出的作業（分數預設看不到）。
 */
export * from "./core/base.ts";
export * from "./core/access.ts";
export * from "./core/views.ts";
export * from "./core/notify.ts";
export * from "./core/activity.ts";
export * from "./core/people.ts";
export * from "./core/grading.ts";
export * from "./core/router.ts";

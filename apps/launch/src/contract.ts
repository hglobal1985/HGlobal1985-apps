/**
 * 前後端共用的資料格式總入口（杜杜龍 2026-11-27 拆檔）：實際內容依功能放在 contract/*.ts，這裡全部轉出。
 * 新增型別或常數：放進對應的 contract 檔並 export；不要再寫回這個檔案。
 */
export * from "./contract/members-courses.ts";
export * from "./contract/orders-central.ts";
export * from "./contract/media-misc.ts";
export * from "./contract/achievements.ts";
export * from "./contract/ui-config.ts";
export * from "./contract/admin.ts";
export * from "./contract/notices.ts";
export * from "./contract/perm.ts";
export * from "./contract/locker.ts";
export * from "./contract/card.ts";
export * from "./contract/line-replies.ts";
export * from "./contract/transcribe.ts";
export * from "./contract/glossary.ts";
export * from "./contract/tr-edits.ts";
export * from "./contract/chat.ts";
export * from "./contract/files.ts";
export * from "./contract/storage.ts";
export * from "./contract/email.ts";
export * from "./contract/space.ts";
export * from "./contract/reels.ts";
export * from "./contract/reel-rec.ts";
export * from "./contract/monthly-report.ts";
export * from "./contract/reel-stats.ts";
export * from "./contract/skins.ts";
export * from "./contract/overview.ts";
export * from "./contract/device.ts";
export * from "./contract/ganjing.ts";
export * from "./contract/owner-watch.ts";
export * from "./contract/cloud-usage.ts";
export * from "./contract/ai-quota.ts";
export * from "./contract/guard.ts";

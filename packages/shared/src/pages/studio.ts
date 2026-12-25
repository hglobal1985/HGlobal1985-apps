import { type AdminPage, SUPER } from "./def.ts";

/** 「studio」這一區的後台頁。 */
export const studioPages: AdminPage[] = [
  { code: "ai.uses", room: "system", title: "AI 使用次數", path: "/admin/ai-uses", roles: SUPER, words: "AI 次數 額度 逐字稿 分鐘 問課程 問講師 獎銜 一天幾次", hint: "每一種 AI 功能，各級獎銜一天可以用幾次；也可以單獨給某一位", icon: "ph-gauge", old: ["/admin/transcribe-quota"] },
  { code: "ai", room: "system", title: "AI 中心", path: "/admin/ai", roles: SUPER, words: "AI Claude Cloudflare 模型 額度 花費 每日上限 測試", hint: "現在用哪一種 AI、今天用了多少、每天和每月的上限", icon: "ph-robot", old: ["/admin/ai-models", "/admin/ai-text"] },
];

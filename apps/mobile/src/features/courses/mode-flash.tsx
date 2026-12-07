import type { CourseViewMode } from "./view-toggle";

/** 顯示模式的正式名稱（杜杜龍 2026-11-15 定名；2026-11-18「系列」正式改名「所有系列」；2026-12-05「教育中心」模式永久移除）。 */
export const MODE_NAME: Record<CourseViewMode, string> = { series: "所有系列", chapter: "單元", people: "人物" };

/**
 * 切換模式的提示視窗已移除（杜杜龍 2026-12-06：模式按鈕已經有中文字）。
 * 保留這個空函式讓各處呼叫不用改；不要再加回全螢幕文字提醒。
 */
export function flashMode(_mode: CourseViewMode, _color: string): void {}

import type { NoticeTypeDef } from "./def.ts";

/** 「watch」這一區會發的通知。 */
export const watchNotices = {
  video_down: { label: "影片播不出來", desc: "有人看課時影片播不出來，按了「通知網站管理員」（給超級管理員，同一支影片一天併成一則）", group: "system", icon: "warning", push: "quiet", staff: true },
} satisfies Record<string, NoticeTypeDef>;

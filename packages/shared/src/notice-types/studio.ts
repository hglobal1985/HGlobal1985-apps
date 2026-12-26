import type { NoticeTypeDef } from "./def.ts";

/** 「studio」這一區會發的通知。 */
export const studioNotices = {
  speech_fix: { label: "改錯字採用了", desc: "你幫忙改的逐字稿錯字，總部採用了（12 小時內併成一則）", group: "me", icon: "checkbox", push: "quiet" },
} satisfies Record<string, NoticeTypeDef>;

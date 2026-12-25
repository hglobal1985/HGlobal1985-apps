import type { NoticeTypeDef } from "./def.ts";

/** 「admin」這一區會發的通知。 */
export const adminNotices = {
  drill: { label: "每月還原演練", group: "system", icon: "ph-arrow-counter-clockwise-bold", push: "quiet", staff: true, desc: "每個月 1 日拿最新的備份真的還原一次，成功或失敗都說一聲" },
} satisfies Record<string, NoticeTypeDef>;

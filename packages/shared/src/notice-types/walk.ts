import type { NoticeTypeDef } from "./def.ts";

/** 「walk」這一區會發的通知。 */
export const walkNotices = {
  team_ask: { label: "想陪你一起學", desc: "帶你的人想看你學到哪裡，請你同意（同一位只問一次）", group: "me", icon: "people", push: "quiet" },
  team_ok: { label: "同意讓你陪", desc: "你帶的人同意讓你看到他學到哪裡（手機不響）", group: "me", icon: "people", push: "none" },
} satisfies Record<string, NoticeTypeDef>;

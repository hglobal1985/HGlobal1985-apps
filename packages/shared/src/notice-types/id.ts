import type { NoticeTypeDef } from "./def.ts";

/** 會員中心發的通知（審核結果用 apply、等你審核用 task、邀請用 invite，在 talk.ts）。會員中心的種類怎麼對到這裡：apps/learn/src/domains/members/news.ts。 */
export const idNotices = {
  couple: { label: "夫妻綁定", desc: "有人和你綁定為夫妻、解除綁定，或共用的獎銜更新了", group: "me", icon: "heart", push: "ring" },
  changed: { label: "資料被更改", desc: "協助窗口或總部幫你改了資料", group: "me", icon: "id-card", push: "quiet" },
  login: { label: "登入方式", desc: "你的帳號加上了新的登入方式", group: "me", icon: "information-circle", push: "ring" },
  merged: { label: "帳號合併", desc: "你的兩個帳號合在一起了，或又拆開了", group: "me", icon: "people", push: "ring" },
} satisfies Record<string, NoticeTypeDef>;

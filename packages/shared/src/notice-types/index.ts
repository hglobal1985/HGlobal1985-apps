import type { NoticeHelper, NoticeTypeDef } from "./def.ts";
import { adminNotices } from "./admin.ts";
import { idNotices } from "./id.ts";
import { studioNotices } from "./studio.ts";
import { talkNotices } from "./talk.ts";
import { walkNotices } from "./walk.ts";
import { watchNotices } from "./watch.ts";

/** 全部的通知種類。要新增：放進自己那一區的檔案。 */
export const NOTICE_TYPES = { ...idNotices, ...watchNotices, ...adminNotices, ...studioNotices, ...talkNotices, ...walkNotices };
export type NoticeType = keyof typeof NOTICE_TYPES;
export const noticeDef = (t: string): NoticeTypeDef | undefined => (NOTICE_TYPES as Record<string, NoticeTypeDef>)[t];
/** 這一種通知在哪一位 AI助理那裡看：全站只有這一個判斷。沒寫的、沒登記過的（以前搬過來的）都歸報名與審核，才不會有一則沒人收。 */
export const helperOf = (type: string): NoticeHelper => noticeDef(type)?.helper ?? "task";
export * from "./def.ts";

import type { NoticeTypeDef } from "./def.ts";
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
export * from "./def.ts";

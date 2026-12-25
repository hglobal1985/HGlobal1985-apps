/**
 * 每月課表：這個月有哪些中心已經上傳了（「5 說」的課表上傳提醒用）。
 * 「6 走」做好課表的資料表以後，把這裡換成真的查詢；null＝不知道，不知道就不提醒任何人。
 */
import type { Base } from "../../kernel/base.ts";

export const uploadedSchedules = async (_b: Base, _ym: string): Promise<Set<string> | null> => null;

/**
 * 課程唯一的網址（杜杜龍 2026-12-17 改）：有主辦中心＝/中心縮寫/編號（例 /122/5，不管有沒有掛系列）；沒有主辦中心但系列有短網址＝/系列縮寫/編號；都沒有（孤兒）＝/course/流水號。
 * 不管從哪裡進來（系列卡、中心卡、搜尋…），分享、邀請、網址列一律用這裡，不可各自拼網址。
 */
type PathCourse = { id: string; pagePath?: string | null; no?: number | null; invitePath?: string | null };
export const coursePath = (c: PathCourse): string => (c.pagePath ? `/${c.pagePath}` : `/course/${c.no ?? c.id}`);
/** 邀請／分享：系列只有這一門課時，略過最末端直接用系列短網址。 */
export const courseInvitePath = (c: PathCourse): string => (c.invitePath ? `/${c.invitePath}` : coursePath(c));

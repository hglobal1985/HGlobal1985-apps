/** 「備份與還原」幾個檔案共用的小東西。 */
import { BEFORE, backupDay } from "@shared/backup.ts";
import { dateLine, twStamp } from "@shared/time.ts";

export const BACKUPS = "/admin/backups";
export const num = (n: number): string => n.toLocaleString("en-US");
export const clockText = (at: string): string => twStamp(at).slice(11);
/** 「12 月 25 日・星期五」；還原前自動存的那一份寫清楚。 */
export function backupName(id: string, at: string): string {
  const day = backupDay(id);
  if (!day || id.startsWith(BEFORE)) return "放回去以前存的";
  return dateLine(Date.parse(day ? `${day}T04:00:00Z` : at));
}

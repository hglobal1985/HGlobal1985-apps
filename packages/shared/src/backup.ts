/** 備份、還原、每月演練（前後端共用的格式和純計算）。真的讀寫資料庫和檔案的在 backup-io.ts（只給伺服器用）。 */
import { addDays, twDay } from "./time.ts";

/** 一份檔案：檔名、幾筆、壓縮後多大。 */
export type BackupFile = { f: string; n: number; b: number };
/** 一張表備份了什麼。after＝做到一半，下一次從哪裡接著讀。 */
export type BackupTable = { db: string; t: string; cols: string[]; pk: string[]; files: BackupFile[]; done?: boolean; after?: (string | number | null)[] };
export const rowsIn = (t: Pick<BackupTable, "files">): number => t.files.reduce((a, f) => a + f.n, 0);

/** 每天的留幾天、每週的留幾份、每月的留幾份、還原前自動存的留幾天。 */
export const KEEP = { days: 14, weeks: 8, months: 6, before: 60 } as const;
/** 刪除帳號滿幾天，舊備份裡也把他拿掉：之前誤刪的還救得回來（會員中心也是同樣的天數）。 */
export const SCRUB_DAYS = 21;
/** 還原之前自動存的那一份：編號前面加這個。 */
export const BEFORE = "before-";
/** 備份的編號 → 哪一天（2026-12-25、2026-12-25-1530 都是那一天）；還原前存的是 null。 */
export const backupDay = (id: string): string | null => (id.startsWith(BEFORE) ? null : (/^\d{4}-\d{2}-\d{2}/.exec(id)?.[0] ?? null));
export type KeepAs = "day" | "week" | "month" | "before";
/**
 * 每一份為什麼還留著；不在答案裡的就可以刪。
 * 每天的留 14 天；每個星期最早那一份留 8 個星期；每個月最早那一份留 6 個月；還原前存的留 60 天。
 */
export function keepBackups(list: readonly { id: string; at: string }[], today: string = twDay()): Map<string, KeepAs> {
  const out = new Map<string, KeepAs>();
  const seen = new Set<string>();
  const first = (kind: string, slot: string, cut: string, day: string): boolean => {
    if (seen.has(`${kind}${slot}`)) return false;
    seen.add(`${kind}${slot}`);
    return day > cut;
  };
  for (const x of [...list].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))) {
    const day = backupDay(x.id);
    if (!day) {
      if (twDay(Date.parse(x.at)) > addDays(today, -KEEP.before)) out.set(x.id, "before");
      continue;
    }
    // 這個星期從哪一天（星期日）開始。
    const week = addDays(day, -new Date(`${day}T00:00:00Z`).getUTCDay());
    const month = first("m", day.slice(0, 7), addDays(today, -KEEP.months * 31), day);
    const weekly = first("w", week, addDays(today, -KEEP.weeks * 7), day);
    if (day > addDays(today, -KEEP.days)) out.set(x.id, month ? "month" : weekly ? "week" : "day");
    else if (month || weekly) out.set(x.id, month ? "month" : "week");
  }
  return out;
}

/** 給人看的分類：照資料表是哪一區的（domains 的名字）分；tables＝特別指定的那幾張。沒分到的算「其他」。 */
export const BACKUP_GROUPS = [
  { key: "course", label: "課程與教材", icon: "ph-graduation-cap-fill", domains: ["catalog", "studio", "media", "share", "imports", "words"], tables: [] },
  { key: "learn", label: "會員的學習紀錄", icon: "ph-chart-line-up-fill", domains: ["play", "reels", "achieve", "stats"], tables: [] },
  { key: "social", label: "讚、留言、訂閱", icon: "ph-heart-fill", domains: ["social"], tables: [] },
  { key: "orders", label: "報名", icon: "ph-ticket-fill", domains: ["orders"], tables: [] },
  { key: "places", label: "中心、課表、停車場", icon: "ph-buildings-fill", domains: ["centers"], tables: [] },
  { key: "albums", label: "相簿、清單、食譜", icon: "ph-images-fill", domains: ["albums", "lists", "recipes"], tables: [] },
  { key: "files", label: "檔案與雲端頻道", icon: "ph-folder-fill", domains: ["files", "locker", "line"], tables: [] },
  { key: "chat", label: "聊天（好友、對話清單、群發）", icon: "ph-chat-circle-fill", domains: ["chat"], tables: [] },
  { key: "notices", label: "通知與提醒", icon: "ph-bell-fill", domains: ["notices"], tables: [] },
  { key: "settings", label: "後台設定", icon: "ph-sliders-horizontal-bold", domains: ["admin", "home", "find"], tables: ["settings"] },
  { key: "ai", label: "AI 和花費的紀錄", icon: "ph-robot-fill", domains: ["ai", "ops"], tables: [] },
  { key: "other", label: "登入和操作紀錄", icon: "ph-clock-counter-clockwise-bold", domains: [], tables: [] },
] as const satisfies readonly { key: string; label: string; icon: string; domains: readonly string[]; tables: readonly string[] }[];
export type BackupGroup = (typeof BACKUP_GROUPS)[number]["key"];
export function groupOf(table: string, domain: string): BackupGroup {
  const has = (list: readonly string[], x: string) => list.includes(x);
  return (BACKUP_GROUPS.find((g) => has(g.tables, table)) ?? BACKUP_GROUPS.find((g) => has(g.domains, domain)) ?? BACKUP_GROUPS.at(-1)!).key;
}
/** 只備份、不能從後台放回去的：放回去反而會出事。 */
export const NO_RESTORE: Record<string, string> = { sessions: "放回去會讓登出過的手機又變成登入" };

/** 還原的時候要先放哪一張：被別人指到的先放（課程要在教材前面）。refs＝這張表指到哪幾張。 */
export function parentsFirst(tables: readonly string[], refs: (t: string) => readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const go = (t: string): void => {
    if (seen.has(t)) return;
    seen.add(t);
    for (const p of refs(t)) if (tables.includes(p)) go(p);
    out.push(t);
  };
  tables.forEach(go);
  return out;
}

/** missing＝只把不見的補回來；all＝改過的也換回那一天的樣子。之後才新增的，兩種都不會動。 */
export type RestoreMode = "missing" | "all";
export type BackupRow = { id: string; at: string; doneAt: string | null; tables: number; rows: number; bytes: number; keep: KeepAs | null; /** 還沒做完＝做到哪；沒做成＝原因。 */ note: string };
export type RestoreRow = { id: string; backup: string; by: string; at: string; doneAt: string | null; /** null＝還在做。 */ ok: boolean | null; n: number; note: string };
/** 會員中心自己的備份：最後一次成功的那一份、今天沒做成的原因（沒有＝空白）、最近一次演練。 */
export type MembersBackup = { last: BackupRow | null; bad: string; drill: { at: string; ok: boolean; note: string } | null };
/** GET /admin/backups。members：null＝會員中心現在沒有回答。 */
export type BackupsPage = { members: MembersBackup | null; list: BackupRow[]; restores: RestoreRow[]; drills: RestoreRow[]; /** 上一次把刪除的會員從舊備份拿掉；還沒有過是 null。 */ scrub: { at: string; note: string } | null; /** 正在做的事，沒有＝空白。 */ doing: string };
export type BackupPart = { key: BackupGroup; label: string; icon: string; rows: number; tables: { t: string; what: string; rows: number; /** 不能從這裡放回去的原因。 */ no?: string }[] };
/** GET /admin/backups/:id */
export type BackupDetail = { backup: BackupRow; parts: BackupPart[] };
/** 和現在比對：一次比一份檔案，next＝下一次從第幾份接著比（null＝比完了）。 */
export type BackupDiff = { next: number | null; files: number; /** 比過幾筆。 */ n: number; missing: number; changed: number; examples: { t: string; /** 只是排列用的號碼：主鍵可能是 LINE 編號、憑證，不給。 */ k: string; title: string; missing: boolean }[] };

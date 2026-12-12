/** LINE 自動回覆文字範本的讀寫與代入（杜杜龍 2026-12-12，範本定義在 contract/line-replies.ts）。 */
import { LINE_REPLY_DEFS, type LineReplies, type LineReplyKey } from "../contract/line-replies.ts";
import type { D1Database } from "../d1.ts";

const KEY = "line_replies";
const MAX = 1500;

/** 讀改過的範本（只含有改過的鍵）。 */
export async function loadCustomReplies(db: D1Database): Promise<Partial<LineReplies>> {
  try {
    const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>();
    const raw = row ? (JSON.parse(row.value) as Record<string, unknown>) : {};
    const out: Partial<LineReplies> = {};
    for (const d of LINE_REPLY_DEFS) if (typeof raw[d.key] === "string" && (raw[d.key] as string).trim()) out[d.key] = (raw[d.key] as string).slice(0, MAX);
    return out;
  } catch {
    return {};
  }
}

/** 全部範本（改過的蓋過預設）。 */
export async function loadReplies(db: D1Database): Promise<LineReplies> {
  const custom = await loadCustomReplies(db);
  return Object.fromEntries(LINE_REPLY_DEFS.map((d) => [d.key, custom[d.key] ?? d.def])) as LineReplies;
}

/** 存：和預設一樣或空白的不存（＝用預設）。 */
export async function saveReplies(db: D1Database, input: unknown): Promise<Partial<LineReplies>> {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Partial<LineReplies> = {};
  for (const d of LINE_REPLY_DEFS) {
    const v = typeof raw[d.key] === "string" ? (raw[d.key] as string).replace(/\r\n/g, "\n").trim().slice(0, MAX) : "";
    if (v && v !== d.def) out[d.key] = v;
  }
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(KEY, JSON.stringify(out))
    .run();
  return out;
}

/** 把 {名稱} 換成當下的值；不認得的名稱照原樣留著。 */
export const fillReply = (tpl: string, vars: Record<string, string | number> = {}) => tpl.replace(/\{([^{}\s]{1,10})\}/g, (_m, k: string) => (k in vars ? String(vars[k]) : _m));

/** 讀範本並代入。 */
export const replyText = (r: LineReplies, key: LineReplyKey, vars?: Record<string, string | number>) => fillReply(r[key], vars);

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { D1Database, D1PreparedStatement, D1Result } from "../src/d1.ts";
import type { RoomSql } from "../src/core/chat-room-core.ts";
import { memoryRooms } from "../src/core/chat-rooms.ts";

/** 以 node:sqlite 模擬 D1（測試用），並套用 migrations。 */
/**
 * 測試用資料庫（套用全部 migration）。
 * firstLesson（預設 true）＝測試資料捷徑：新建的一般課程自動帶一堂空白「第 1 堂」。
 * 正式程式自 2026-11-16 起新增課程不再自動建立章節（杜杜龍指示）；這個捷徑只是讓早期寫好、需要一堂章節的測試不必各自多建一堂。
 * 要驗證「新增課程沒有章節」的測試請傳 { firstLesson: false }。
 */
export function createTestDb(opts: { firstLesson?: boolean; /** 聊天專用資料庫（migrations-chat/）。 */ chat?: boolean } = {}): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const dir = new URL(opts.chat ? "../migrations-chat/" : "../migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  if (!opts.chat) seedFix(db, opts);
  // 聊天的訊息存在各聊天室的小房間（杜杜龍 2026-12-19）：測試用同一份房間邏輯，每間一個記憶體 SQLite。
  if (opts.chat) return Object.assign(wrap(db), { rooms: memoryRooms(() => roomSql(new DatabaseSync(":memory:"))) });
  return wrap(db);
}
const roomSql = (d: DatabaseSync): RoomSql => ({ all: <T,>(q: string, ...b: unknown[]) => d.prepare(q).all(...(b as never[])) as T[], run: (q, ...b) => void d.prepare(q).run(...(b as never[])) });
/** 測試直接看某個聊天室房間裡的原始資料（例如收回的原文永久保留）。 */
export const testRoom = (db: D1Database, convId: number) => ((db as unknown as { rooms: ReturnType<typeof memoryRooms> }).rooms).core(convId);
function seedFix(db: DatabaseSync, opts: { firstLesson?: boolean }) {
  // 章節與教材已統一（杜杜龍 2026-12-11）：免費、沒日期的卡＝純教材卡（不用報名）。種子資料的免費課程補上活動日期，維持「要報名的一般課程」。
  db.exec("UPDATE courses SET event_start = '2030-01-05' WHERE is_list = 0 AND price_twd = 0 AND COALESCE(event_start, '') = ''");
  if (opts.firstLesson !== false)
    db.exec("CREATE TRIGGER test_first_lesson AFTER INSERT ON courses WHEN NEW.is_list = 0 AND IFNULL(NEW.created_by_sub, '') <> '' AND NEW.title NOT LIKE '%（複製）' BEGIN INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type) VALUES (NEW.id || '-l1', NEW.id, 1, '第 1 堂', 0, 'demo'); UPDATE courses SET event_start = '2030-01-05' WHERE id = NEW.id AND COALESCE(event_start, '') = ''; END;");
}
function wrap(db: DatabaseSync): D1Database {
  const statement = (sql: string, values: unknown[] = []): D1PreparedStatement & { exec(): D1Result } => {
    // 正式 D1 一個 UNION 查詢最多 5 段（超過會「too many terms in compound SELECT」整個請求失敗）；本機 SQLite 沒這個限制，
    // 所以這裡模擬擋下（2026-12-07 公開圖片的使用中檢查差點因此讓全站圖片壞掉）。只數最外層＋子查詢裡的 UNION 總數，寧可嚴一點。
    if ((sql.match(/\bUNION\b/gi)?.length ?? 0) > 4) throw new Error("D1_ERROR: too many terms in compound SELECT（D1 一個查詢最多 5 段 UNION）");
    const args = () => values.map((v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v)) as never[];
    const exec = (): D1Result => {
      const st = db.prepare(sql);
      if (/^\s*(SELECT|WITH|PRAGMA|EXPLAIN)/i.test(sql)) return { results: st.all(...args()) as unknown[] };
      if (/\bRETURNING\b/i.test(sql)) {
        const results = st.all(...args()) as unknown[]; // 正式 D1 的 INSERT／UPDATE … RETURNING 會把那幾列回傳
        return { results, meta: { changes: results.length } };
      }
      const r = st.run(...args());
      return { results: [], meta: { changes: Number(r.changes) } };
    };
    return {
      bind: (...v: unknown[]) => statement(sql, v),
      first: async <T,>() => ((db.prepare(sql).get(...args()) as T | undefined) ?? null),
      all: async <T,>() => exec() as D1Result<T>,
      run: async () => exec(),
      exec,
    };
  };
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      db.exec("BEGIN");
      try {
        const out = statements.map((s) => (s as ReturnType<typeof statement>).exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

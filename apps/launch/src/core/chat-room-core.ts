/**
 * 一個聊天室自己的訊息倉庫（杜杜龍 2026-12-19「未來 2 萬～20 萬人、第一優先是系統穩定」）。
 *
 * 為什麼不放在聊天資料庫（learn-chat）：
 * - 一個 D1 資料庫最多 10 GB，訊息又永久保留（杜杜龍：所有留言都無法刪除），人數到 20 萬時半年就會滿。
 * - 每個聊天室一個「小房間」（Cloudflare Durable Object，各自有 10 GB），房間數沒有上限；熱鬧的房間也不會拖慢別人。
 * - 開著聊天室每幾秒問一次新訊息，只問這個房間，完全不碰聊天資料庫（資料庫只留清單、名錄、好友這些小資料）。
 *
 * 這個檔案只有「房間裡的邏輯」，不依賴 Cloudflare：正式站由 src/chat-do.ts 包成 Durable Object，測試用 node:sqlite 直接跑同一份。
 */

import { CHAT_MSG_PAGE } from "../contract/chat.ts";

/** 房間的資料庫（Durable Object 內建的 SQLite；測試用 node:sqlite）。 */
export interface RoomSql {
  all<T>(sql: string, ...binds: unknown[]): T[];
  run(sql: string, ...binds: unknown[]): void;
}
export type RoomMsgRow = { seq: number; by_sub: string; kind: string; body: string; ref: string | null; meta: string | null; at: string };
/** 房間回給伺服器的錯誤（伺服器再換成一般的錯誤訊息給畫面）。 */
export type RoomErr = { status: number; code: string; message: string };
export class RoomError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const err = (status: number, code: string, message: string): never => {
  throw new RoomError(status, code, message);
};
/** 這個房間還不知道成員是誰（第一次用到）：伺服器查聊天資料庫補上後重試。 */
export const ROOM_UNINIT = "room_uninit";

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS msgs (seq INTEGER PRIMARY KEY, by_sub TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text', body TEXT NOT NULL DEFAULT '', ref TEXT, meta TEXT, at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_msgs_at ON msgs(at)",
  "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
];
const COLS = "seq, by_sub, kind, body, ref, meta, at";
const RECALLED = `(meta IS NOT NULL AND meta LIKE '%"recalled"%')`;
/** 一頁幾則（和畫面約定的同一個數字）。 */
export const ROOM_PAGE = CHAT_MSG_PAGE;
const metaOf = (m: string | null): { recalled?: string; bc?: number } => {
  try {
    return m ? (JSON.parse(m) as { recalled?: string; bc?: number }) : {};
  } catch {
    return {};
  }
};
const likeOf = (q: string) => `%${q.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;

export class RoomCore {
  private members: [string, string] | null = null;
  private readonly sql: RoomSql;
  constructor(sql: RoomSql) {
    this.sql = sql;
    for (const s of SCHEMA) sql.run(s);
    const m = sql.all<{ v: string }>("SELECT v FROM kv WHERE k = 'members'")[0];
    if (m) this.members = JSON.parse(m.v) as [string, string];
  }
  private get(k: string): string | null {
    return this.sql.all<{ v: string }>("SELECT v FROM kv WHERE k = ?", k)[0]?.v ?? null;
  }
  private put(k: string, v: string) {
    this.sql.run("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v);
  }
  private lastSeq(): number {
    return this.sql.all<{ n: number | null }>("SELECT MAX(seq) AS n FROM msgs")[0]?.n ?? 0;
  }
  private readOf(sub: string): number {
    return Number(this.get(`read:${sub}`) ?? 0);
  }
  /** 只有這個對話的兩個人（或秘書角色）可以用。回傳對方。 */
  private check(sub: unknown): string {
    if (!this.members) return err(409, ROOM_UNINIT, "聊天室準備中");
    if (typeof sub !== "string" || !this.members.includes(sub)) return err(404, "not_found", "找不到這個聊天室");
    return this.members[0] === sub ? this.members[1] : this.members[0];
  }
  private one(seq: number): RoomMsgRow | null {
    return this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE seq = ?`, seq)[0] ?? null;
  }

  /** 所有動作的入口（Durable Object 與測試共用）。 */
  handle(op: string, b: Record<string, unknown>): unknown {
    const num = (k: string) => (typeof b[k] === "number" && Number.isSafeInteger(b[k]) ? (b[k] as number) : undefined);
    if (op === "init") {
      if (!this.members && typeof b.a === "string" && typeof b.b === "string") {
        this.members = [b.a, b.b];
        this.put("members", JSON.stringify(this.members));
      }
      return { ok: true };
    }
    const peer = this.check(b.sub);
    const me = b.sub as string;
    switch (op) {
      // 一頁訊息（before＝往上翻、after＝定時問新的、from＝搜尋跳到舊訊息），順便記已讀。
      case "page": {
        const before = num("before");
        const after = num("after");
        const from = num("from");
        const span = after == null && from != null;
        const rows =
          after != null ? this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE seq > ? ORDER BY seq LIMIT 200`, after)
          : span ? this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE seq < ? AND seq >= ? ORDER BY seq DESC LIMIT 3000`, before ?? Number.MAX_SAFE_INTEGER, Math.max(0, from! - 3)).reverse()
          : this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE seq < ? ORDER BY seq DESC LIMIT ${ROOM_PAGE + 1}`, before ?? Number.MAX_SAFE_INTEGER);
        const more = after == null && (span ? (rows[0]?.seq ?? 0) > 1 : rows.length > ROOM_PAGE);
        const msgs = after != null || span ? rows : rows.slice(0, ROOM_PAGE).reverse();
        const last = this.lastSeq();
        // 真的在看（seen）才算已讀；往上翻舊訊息不算。advanced＝這次讀到了新的（伺服器才去更新清單的未讀數）。
        let advanced = false;
        if (b.seen === true && before == null && this.readOf(me) < last) this.put(`read:${me}`, String(last)), (advanced = true);
        const recalled = after != null ? this.sql.all<{ seq: number }>(`SELECT seq FROM msgs WHERE seq > ? AND seq <= ? AND ${RECALLED}`, Math.max(0, after - 300), after).map((r) => r.seq) : [];
        return { msgs, more, peer, peerRead: this.readOf(peer), lastSeq: last, advanced, recalled };
      }
      case "get":
        return this.one(num("seq") ?? 0);
      // 分享（轉傳）用：選的那幾則（收回的不給）。
      case "getMany": {
        const seqs = Array.isArray(b.seqs) ? b.seqs.filter((x): x is number => typeof x === "number").slice(0, 50) : [];
        if (!seqs.length) return [];
        return this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE seq IN (SELECT value FROM json_each(?)) AND NOT ${RECALLED} ORDER BY seq`, JSON.stringify(seqs));
      }
      case "send": {
        const seq = this.lastSeq() + 1;
        const at = typeof b.at === "string" ? b.at : new Date().toISOString();
        this.sql.run("INSERT INTO msgs (seq, by_sub, kind, body, ref, meta, at) VALUES (?, ?, ?, ?, ?, ?, ?)", seq, me, String(b.kind ?? "text"), String(b.body ?? ""), typeof b.ref === "string" ? b.ref : null, typeof b.meta === "string" ? b.meta : null, at);
        this.put(`read:${me}`, String(seq)); // 自己傳的＝自己讀過
        return { msg: this.one(seq), peer };
      }
      case "recall": {
        const seq = num("seq") ?? 0;
        const r = this.one(seq) ?? err(404, "not_found", "找不到這則訊息");
        if (r.by_sub !== me) err(403, "forbidden", "只能收回自己傳的訊息");
        const m = metaOf(r.meta);
        if (m.bc) err(400, "bad_request", "群發的訊息不能收回");
        if (m.recalled) return { done: false, last: false, peer };
        this.sql.run("UPDATE msgs SET meta = ? WHERE seq = ?", JSON.stringify({ ...m, recalled: new Date().toISOString() }), seq);
        return { done: true, last: seq === this.lastSeq(), peer };
      }
      // 這個聊天室裡含有關鍵字的文字訊息：一個「出現的地方」算一筆（同一則出現兩次算 2）。
      case "find": {
        const k = String(b.q ?? "");
        if (!k) return [];
        const rows = this.sql.all<{ seq: number; body: string }>(`SELECT seq, body FROM msgs WHERE kind = 'text' AND NOT ${RECALLED} AND body LIKE ? ESCAPE '\\' ORDER BY seq LIMIT 1000`, likeOf(k));
        const kl = k.toLowerCase();
        const out: number[] = [];
        for (const r of rows) {
          const low = r.body.toLowerCase();
          let n = 0;
          for (let at = low.indexOf(kl); at >= 0; at = low.indexOf(kl, at + kl.length)) n++;
          for (let i = 0; i < Math.max(1, n); i++) out.push(r.seq);
        }
        return out;
      }
      // 日曆跳日期：那一刻以後的第一則；沒有就最後一則。
      case "date": {
        const from = String(b.from ?? "");
        const r = this.sql.all<{ seq: number }>("SELECT seq FROM msgs WHERE at >= ? ORDER BY seq LIMIT 1", from)[0] ?? this.sql.all<{ seq: number }>("SELECT seq FROM msgs ORDER BY seq DESC LIMIT 1")[0];
        return r?.seq ?? null;
      }
      // 聊天首頁搜尋：這個房間裡含關鍵字的文字訊息（新的在前）。
      case "search": {
        const k = String(b.q ?? "");
        if (!k) return [];
        return this.sql.all<{ seq: number; body: string; at: string }>(`SELECT seq, body, at FROM msgs WHERE kind = 'text' AND NOT ${RECALLED} AND body LIKE ? ESCAPE '\\' ORDER BY seq DESC LIMIT ?`, likeOf(k), num("limit") ?? 100);
      }
      // 測試、維運用：這個房間有幾則訊息、原文（收回的原文永久保留）。
      case "raw":
        return this.one(num("seq") ?? 0);
      case "count":
        return this.sql.all<{ n: number }>("SELECT COUNT(*) AS n FROM msgs")[0]?.n ?? 0;
      default:
        return err(400, "bad_request", "不認得的動作");
    }
  }
}

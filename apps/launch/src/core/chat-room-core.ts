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
  /** 最後一則的編號。刪除過訊息的房間記著用過的最大編號（top），新訊息的編號不會和刪掉的重複。 */
  private lastSeq(): number {
    return Math.max(this.sql.all<{ n: number | null }>("SELECT MAX(seq) AS n FROM msgs")[0]?.n ?? 0, Number(this.get("top") ?? 0));
  }
  /** 最近被刪除的訊息編號（開著聊天室的畫面靠這個把它拿掉；只有編號，沒有內容）。 */
  private erasedList(): number[] {
    try {
      return JSON.parse(this.get("erased") ?? "[]") as number[];
    } catch {
      return [];
    }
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

  /** 合併用：整個房間的訊息一頁（2000 則）＋兩邊的已讀位置。 */
  private dump(after: number) {
    const msgs = this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE seq > ? ORDER BY seq LIMIT 2000`, after);
    const reads: Record<string, number> = {};
    for (const r of this.sql.all<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k LIKE 'read:%'")) reads[r.k.slice(5)] = Number(r.v) || 0;
    return { msgs, more: msgs.length === 2000, reads, members: this.members };
  }
  /** 合併用：房間裡的 from 會員改成 to（成員、訊息傳送者、已讀位置）。可重複執行。 */
  private rename(b: Record<string, unknown>) {
    const from = String(b.from ?? ""), to = String(b.to ?? "");
    if (!from || !to || from === to) return { ok: false };
    if (this.members) {
      this.members = this.members.map((x) => (x === from ? to : x)).sort() as [string, string];
      this.put("members", JSON.stringify(this.members));
    }
    this.sql.run("UPDATE msgs SET by_sub = ? WHERE by_sub = ?", to, from);
    const r = this.get(`read:${from}`);
    if (r != null) this.put(`read:${to}`, String(Math.max(Number(r) || 0, this.readOf(to)))), this.sql.run("DELETE FROM kv WHERE k = ?", `read:${from}`);
    return { ok: true };
  }
  /**
   * 合併用：把另一個房間（同一位對方、被併掉帳號的對話）的訊息併進來，全部依時間重新排序、重新編號。
   * 回覆引用的編號、兩邊的已讀位置一起換成新編號；同一個來源房間只會併一次（kv 記 absorbed:房間）。
   */
  private absorb(b: Record<string, unknown>) {
    const src = String(b.src ?? "");
    const from = String(b.from ?? ""), to = String(b.to ?? "");
    const rows = (Array.isArray(b.msgs) ? b.msgs : []) as RoomMsgRow[];
    const otherReads = (b.reads ?? {}) as Record<string, number>;
    const done = () => {
      const last = this.lastSeq();
      const subs = this.members ?? [];
      const unread: Record<string, number> = {};
      const reads: Record<string, number> = {};
      for (const s of subs) {
        reads[s] = this.readOf(s);
        unread[s] = this.sql.all<{ n: number }>("SELECT COUNT(*) AS n FROM msgs WHERE seq > ? AND by_sub <> ?", reads[s], s)[0]?.n ?? 0;
      }
      return { last, lastMsg: last ? this.one(last) : null, reads, unread };
    };
    if (!src || this.get(`absorbed:${src}`)) return done();
    const swap = (x: string) => (x === from ? to : x);
    const mine = this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs ORDER BY seq`);
    const all = [...mine.map((m) => ({ m, side: 0 })), ...rows.map((m) => ({ m: { ...m, by_sub: swap(m.by_sub) }, side: 1 }))];
    // 依時間排；同一秒的維持原本先後（同一邊照原編號，兩邊同時間的保留這個房間的在前）
    all.sort((x, y) => (x.m.at < y.m.at ? -1 : x.m.at > y.m.at ? 1 : x.side - y.side || x.m.seq - y.m.seq));
    const map = [new Map<number, number>(), new Map<number, number>()];
    all.forEach((x, i) => map[x.side]!.set(x.m.seq, i + 1));
    /** 舊的已讀位置換成新編號：那一邊「編號不超過舊已讀」的最後一則的新編號。 */
    const mapRead = (side: number, old: number) => {
      let best = 0;
      for (const [o, n] of map[side]!) if (o <= old && n > best) best = n;
      return best;
    };
    const subs = new Set<string>([...(this.members ?? []), ...Object.keys(otherReads).map(swap)]);
    const newReads = new Map<string, number>();
    for (const s of subs) {
      const a = mapRead(0, this.readOf(s));
      const o = Object.entries(otherReads).filter(([k]) => swap(k) === s).reduce((m, [, v]) => Math.max(m, mapRead(1, Number(v) || 0)), 0);
      newReads.set(s, Math.max(a, o));
    }
    this.sql.run("DELETE FROM msgs");
    all.forEach((x, i) => {
      let meta = x.m.meta;
      const mm = metaOf(meta) as { reply?: { seq?: number } };
      if (mm.reply && typeof mm.reply.seq === "number") {
        const n = map[x.side]!.get(mm.reply.seq);
        meta = JSON.stringify({ ...mm, reply: { ...mm.reply, seq: n ?? 0 } });
      }
      this.sql.run("INSERT INTO msgs (seq, by_sub, kind, body, ref, meta, at) VALUES (?, ?, ?, ?, ?, ?, ?)", i + 1, x.m.by_sub, x.m.kind, x.m.body, x.m.ref, meta, x.m.at);
    });
    for (const [s, n] of newReads) this.put(`read:${s}`, String(n));
    this.sql.run("DELETE FROM kv WHERE k = ?", `read:${from}`);
    this.put(`absorbed:${src}`, new Date().toISOString());
    return done();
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
    // ---- 會員帳號合併用（杜杜龍 2026-12-20）：只有伺服器內部會呼叫，不檢查成員 ----
    if (op === "dump") return this.dump(num("after") ?? 0);
    if (op === "rename") return this.rename(b);
    if (op === "absorb") return this.absorb(b);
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
        // 這次新讀到的群發（對方傳的）：伺服器幫那幾次群發的「已讀人數」加 1（杜杜龍 2026-12-22）。
        let readBcs: number[] = [];
        const was = this.readOf(me);
        if (b.seen === true && before == null && was < last) {
          readBcs = [...new Set(this.sql.all<{ bc: number | null }>("SELECT json_extract(meta, '$.bc') AS bc FROM msgs WHERE seq > ? AND by_sub <> ? AND meta IS NOT NULL AND meta LIKE '%\"bc\"%'", was, me).map((r) => r.bc).filter((x): x is number => typeof x === "number"))];
          this.put(`read:${me}`, String(last)), (advanced = true);
        }
        const recalled = after != null ? this.sql.all<{ seq: number }>(`SELECT seq FROM msgs WHERE seq > ? AND seq <= ? AND ${RECALLED}`, Math.max(0, after - 300), after).map((r) => r.seq) : [];
        const erased = after != null ? this.erasedList().filter((x) => x <= after && x > after - 300) : [];
        return { msgs, more, peer, peerRead: this.readOf(peer), lastSeq: last, advanced, recalled, erased, readBcs };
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
      // 群發（杜杜龍 2026-12-22 新架構）：會員打開 App 時，伺服器才把這次群發放進他的對話。sub＝送的人（秘書角色或那位夥伴）。
      // 同一次群發（bc）只放一次：已經有了就不再放；文字改過（修改已發出的群發）就把那一則換成新文字。
      // msgs＝[{kind, body, ref, p}]，p＝第幾段（0＝文字那一則，修改時只換它）。
      case "bcast": {
        const bc = num("bc") ?? 0;
        const list = (Array.isArray(b.msgs) ? b.msgs : []) as { kind?: string; body?: string; ref?: string | null; p?: number }[];
        if (!bc || !list.length) return { added: [], edited: null, peer };
        const have = this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs WHERE by_sub = ? AND meta IS NOT NULL AND json_extract(meta, '$.bc') = ? ORDER BY seq`, me, bc);
        if (!have.length && b.only === true) return { added: [], edited: null, peer };
        if (have.length) {
          const want = list.find((x) => (x.p ?? 0) === 0 && (x.kind ?? "text") === "text");
          const old = have.find((r) => ((JSON.parse(r.meta ?? "{}") as { p?: number }).p ?? 0) === 0 && r.kind === "text");
          if (!want || !old || old.body === String(want.body ?? "") || metaOf(old.meta).recalled) return { added: [], edited: null, peer };
          this.sql.run("UPDATE msgs SET body = ? WHERE seq = ?", String(want.body ?? ""), old.seq);
          return { added: [], edited: this.one(old.seq), wasLast: old.seq === this.lastSeq(), peer };
        }
        const at = typeof b.at === "string" ? b.at : new Date().toISOString();
        const extra = (b.meta && typeof b.meta === "object" ? b.meta : {}) as Record<string, unknown>;
        const added: RoomMsgRow[] = [];
        let seq = this.lastSeq();
        for (const x of list.slice(0, 20)) {
          seq += 1;
          this.sql.run("INSERT INTO msgs (seq, by_sub, kind, body, ref, meta, at) VALUES (?, ?, ?, ?, ?, ?, ?)", seq, me, String(x.kind ?? "text"), String(x.body ?? ""), typeof x.ref === "string" ? x.ref : null, JSON.stringify({ ...extra, bc, p: x.p ?? 0 }), at);
          added.push(this.one(seq)!);
        }
        // 送的人這一邊：只有「之前都讀完了」才跟著往後移（會員寫來還沒讀的訊息不能因為群發就變成已讀）。
        if (this.readOf(me) >= seq - added.length) this.put(`read:${me}`, String(seq));
        return { added, edited: null, peer };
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
      // 刪除（杜杜龍 2026-12-22：秘書重複送出的訊息要能刪、不留痕跡）：只能刪自己（或秘書角色）傳的；seqs＝指定的幾則，bc＝某一次群發。
      // 和「收回」不同：整筆從房間刪掉，兩邊畫面都不再出現，也不顯示「已收回」。只記被刪的編號（沒有內容），讓開著的畫面拿掉它。
      case "erase": {
        const seqs = Array.isArray(b.seqs) ? b.seqs.filter((x): x is number => typeof x === "number").slice(0, 200) : [];
        const bc = num("bc");
        const hit = [
          ...(seqs.length ? this.sql.all<{ seq: number }>("SELECT seq FROM msgs WHERE by_sub = ? AND seq IN (SELECT value FROM json_each(?))", me, JSON.stringify(seqs)) : []),
          ...(bc ? this.sql.all<{ seq: number }>("SELECT seq FROM msgs WHERE by_sub = ? AND meta IS NOT NULL AND json_extract(meta, '$.bc') = ?", me, bc) : []),
        ].map((r) => r.seq);
        const gone = [...new Set(hit)].sort((x, y) => x - y);
        if (!gone.length) return { erased: [], peer, last: null, wasLast: false };
        const top = this.lastSeq();
        this.put("top", String(top));
        this.sql.run("DELETE FROM msgs WHERE seq IN (SELECT value FROM json_each(?))", JSON.stringify(gone));
        this.put("erased", JSON.stringify([...this.erasedList(), ...gone].slice(-500)));
        const last = this.sql.all<RoomMsgRow>(`SELECT ${COLS} FROM msgs ORDER BY seq DESC LIMIT 1`)[0] ?? null;
        return { erased: gone, peer, last, wasLast: gone.includes(top), peerRead: this.readOf(peer) };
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

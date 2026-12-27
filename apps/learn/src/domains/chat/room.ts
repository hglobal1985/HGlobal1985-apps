/**
 * 一間聊天室自己的訊息倉庫：放在 Durable Object 內建的 SQLite（一間最多 10 GB、房間數沒有上限），
 * 開著聊天室只問這一間，完全不碰聊天資料庫。這個檔案只有房間裡的邏輯，外殼在 rooms.ts。
 *
 * 正式站已經有很多間，資料表和 kv 的鑰匙都不可以改，只能加：
 *   kv：members＝[成員…]、read:<成員>＝讀到第幾則、top＝用過的最大編號、erased＝最近被刪的編號、absorbed:<房間>＝併過了、
 *       era＝重新編號過幾次（手機裡存的舊訊息要整份丟掉）
 *   msgs.meta：recalled 收回的時間（原文永久留著）、reply 引用、bc＋p 第幾次群發的第幾段、by＋name 哪一位秘書傳的、test 試傳
 */
import { CHAT_MSG_PAGE, type ChatReply, chatPreview, isChatRole } from "../../shared.ts";

export type RoomSql = { all<T>(sql: string, ...v: unknown[]): T[]; run(sql: string, ...v: unknown[]): void };
export type RoomMsg = { seq: number; by_sub: string; kind: string; body: string; ref: string | null; meta: string | null; at: string; cid?: string | null };
export type MsgMeta = { recalled?: string; reply?: ChatReply; bc?: number; p?: number; by?: string; name?: string; test?: boolean };
/** 要放進房間的一則。cid＝傳的人自己取的編號，同一個 cid 重送只會有一則。 */
export type NewMsg = { kind: string; body: string; ref?: string | null; cid?: string | null; meta?: MsgMeta; p?: number };
export type RoomPage = { msgs: RoomMsg[]; more: boolean; last: number; read: number; peerRead: number; recalled: number[]; erased: number[]; era: number };
/** unread＝每位成員現在各有幾則還沒讀（清單的未讀數直接照抄，不用自己加減，就不會越差越多）。 */
export type Sent = { msgs: RoomMsg[]; /** 這次真的放進去的有幾則（0＝全部都是重送）。 */ fresh: number; unread: Record<string, number> };

/** 房間回給伺服器的錯誤（伺服器再換成給人看的）。 */
export class RoomError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const no = (status: number, code: string, message: string): never => {
  throw new RoomError(status, code, message);
};
/** 這間房間還不知道成員是誰（第一次用到）：伺服器補上後再試一次。 */
export const ROOM_NEW = "room_uninit";

const COLS = "seq, by_sub, kind, body, ref, meta, at, cid";
const RECALLED = `(meta IS NOT NULL AND meta LIKE '%"recalled"%')`;
const LIST = "(SELECT value FROM json_each(?))";
/** 有沒有這個字：英文不分大小寫。不用 LIKE，它的比對字最多 50 個位元組，中文十幾個字就超過了。 */
const HAS = `kind = 'text' AND NOT ${RECALLED} AND instr(lower(body), ?) > 0`;
const low = (x: string): string => x.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
const FAR = Number.MAX_SAFE_INTEGER;
/** 開著的畫面往回看幾則有沒有被收回、刪掉。 */
const BACK = 300;

export function metaOf(m: string | null | undefined): MsgMeta {
  try {
    return m ? (JSON.parse(m) as MsgMeta) : {};
  } catch {
    return {};
  }
}
const nums = (v: unknown, max: number): number[] => (Array.isArray(v) ? v.filter((x): x is number => Number.isSafeInteger(x)).slice(0, max) : []);

export class Room {
  private members: string[] | null = null;
  private readonly sql: RoomSql;
  constructor(sql: RoomSql) {
    this.sql = sql;
    sql.run("CREATE TABLE IF NOT EXISTS msgs (seq INTEGER PRIMARY KEY, by_sub TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text', body TEXT NOT NULL DEFAULT '', ref TEXT, meta TEXT, at TEXT NOT NULL)");
    sql.run("CREATE INDEX IF NOT EXISTS idx_msgs_at ON msgs(at)");
    sql.run("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    if (!this.get("cid")) {
      try {
        sql.run("ALTER TABLE msgs ADD COLUMN cid TEXT");
      } catch {
        /* 已經加過了 */
      }
      sql.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_msgs_cid ON msgs(cid) WHERE cid IS NOT NULL");
      this.put("cid", "1");
    }
    const m = this.get("members");
    if (m) this.members = JSON.parse(m) as string[];
  }

  private get(k: string): string | null {
    return this.sql.all<{ v: string }>("SELECT v FROM kv WHERE k = ?", k)[0]?.v ?? null;
  }
  private put(k: string, v: string): void {
    this.sql.run("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v);
  }
  /** 最後一則是第幾則；刪過訊息的房間記著用過的最大編號，新的不會和刪掉的重複。 */
  private last(): number {
    return Math.max(this.sql.all<{ n: number | null }>("SELECT MAX(seq) AS n FROM msgs")[0]?.n ?? 0, Number(this.get("top") ?? 0));
  }
  private readOf(who: string): number {
    return Number(this.get(`read:${who}`) ?? 0);
  }
  private one(seq: number): RoomMsg | null {
    return this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE seq = ?`, seq)[0] ?? null;
  }
  private erased(): number[] {
    try {
      return JSON.parse(this.get("erased") ?? "[]") as number[];
    } catch {
      return [];
    }
  }
  private unread(who: string): number {
    return this.sql.all<{ n: number }>("SELECT COUNT(*) AS n FROM (SELECT 1 FROM msgs WHERE seq > ? AND by_sub <> ? LIMIT 999)", this.readOf(who), who)[0]?.n ?? 0;
  }
  private allUnread(): Record<string, number> {
    return Object.fromEntries((this.members ?? []).map((m) => [m, this.unread(m)]));
  }
  private add(seq: number, by: string, m: NewMsg, meta: MsgMeta, at: string): void {
    this.sql.run(`INSERT INTO msgs (${COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, seq, by, m.kind, m.body, m.ref ?? null, Object.keys(meta).length ? JSON.stringify(meta) : null, at, m.cid ?? null);
  }

  /** 全部動作的入口。 */
  handle(op: string, b: Record<string, unknown>): unknown {
    const n = (k: string): number | null => (Number.isSafeInteger(b[k]) ? (b[k] as number) : null);
    const s = (k: string): string => (typeof b[k] === "string" ? (b[k] as string) : "");
    // 只有伺服器自己會叫的：不用說是誰。
    switch (op) {
      case "init":
        return this.init(b.members);
      case "export":
        return this.dump(n("after") ?? 0, n("limit") ?? 2000);
      case "fill":
        return this.fill(b);
      case "rename":
        return this.rename(s("from"), s("to"));
      case "absorb":
        return this.absorb(s("src"), s("from"), s("to"), (b.msgs ?? []) as RoomMsg[], (b.reads ?? {}) as Record<string, number>);
    }
    const me = s("sub");
    if (!this.members) return no(409, ROOM_NEW, "聊天室準備中");
    if (!me || !this.members.includes(me)) return no(404, "not_found", "找不到這個聊天室");
    switch (op) {
      case "page":
        return this.page(me, { before: n("before"), after: n("after"), from: n("from"), open: b.open === true });
      case "read":
        return this.read(me, n("seq") ?? FAR);
      case "send":
        return this.send(me, (b.msgs ?? []) as NewMsg[], n("reply"), (b.names ?? {}) as Record<string, string>, (b.meta ?? {}) as MsgMeta, s("at"));
      case "bcast":
        return this.bcast(me, n("bc") ?? 0, (b.msgs ?? []) as NewMsg[], (b.meta ?? {}) as MsgMeta, s("at"), b.only === true);
      case "recall":
        return this.recall(me, n("seq") ?? 0, s("at"));
      case "erase":
        return this.erase(me, nums(b.seqs, 200), n("bc"));
      case "many":
        return this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE seq IN ${LIST} AND NOT ${RECALLED} ORDER BY seq`, JSON.stringify(nums(b.seqs, 50)));
      case "find":
        return this.find(s("q"));
      case "search":
        return s("q") ? this.sql.all<{ seq: number; body: string; at: string }>(`SELECT seq, body, at FROM msgs WHERE ${HAS} ORDER BY seq DESC LIMIT ?`, low(s("q")), n("limit") ?? 20) : [];
      case "date": {
        // 日曆跳日期：那一刻以後的第一則；沒有就最後一則。
        const hit = this.sql.all<{ seq: number }>("SELECT seq FROM msgs WHERE at >= ? ORDER BY at, seq LIMIT 1", s("from"))[0];
        return hit?.seq ?? this.sql.all<{ seq: number }>("SELECT seq FROM msgs ORDER BY seq DESC LIMIT 1")[0]?.seq ?? null;
      }
      default:
        return no(400, "bad_op", "不認得的動作");
    }
  }

  private init(members: unknown): { ok: true } {
    if (!this.members && Array.isArray(members) && members.length > 1) {
      this.members = members.map(String);
      this.put("members", JSON.stringify(this.members));
    }
    return { ok: true };
  }

  /**
   * 一頁訊息。before＝往上翻、after＝接著後面的、from＝從這一則附近開始、
   * open＝剛打開：沒讀的比一頁多時，從第一則沒讀的開始（會員和總部、中心的對話永遠停在最新的）。
   */
  private page(me: string, q: { before: number | null; after: number | null; from: number | null; open: boolean }): RoomPage {
    const last = this.last();
    const read = this.readOf(me);
    let from = q.from;
    if (q.open && (isChatRole(me) || !this.members!.some(isChatRole)) && last - read > CHAT_MSG_PAGE - 3) from = Math.max(read + 1, last - 600);
    let msgs: RoomMsg[];
    let more = false;
    if (q.after !== null) msgs = this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE seq > ? ORDER BY seq LIMIT 200`, q.after);
    else if (from !== null) {
      msgs = this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE seq >= ? AND seq < ? ORDER BY seq DESC LIMIT 1000`, Math.max(0, from - 3), q.before ?? FAR).reverse();
      more = this.sql.all("SELECT 1 FROM msgs WHERE seq < ? LIMIT 1", msgs[0]?.seq ?? 0).length > 0;
    } else {
      msgs = this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE seq < ? ORDER BY seq DESC LIMIT ${CHAT_MSG_PAGE + 1}`, q.before ?? FAR);
      more = msgs.length > CHAT_MSG_PAGE;
      msgs = msgs.slice(0, CHAT_MSG_PAGE).reverse();
    }
    const a = q.after;
    return {
      msgs, more, last, read, era: Number(this.get("era") ?? 0),
      peerRead: Math.min(last, ...this.members!.filter((x) => x !== me).map((x) => this.readOf(x))),
      recalled: a === null ? [] : this.sql.all<{ seq: number }>(`SELECT seq FROM msgs WHERE seq > ? AND seq <= ? AND ${RECALLED}`, a - BACK, a).map((r) => r.seq),
      erased: a === null ? [] : this.erased().filter((x) => x <= a && x > a - BACK),
    };
  }

  /** 真的看到第 seq 則了。bcs＝這次才讀到的群發（伺服器幫那幾次的「已讀人數」加一）。 */
  private read(me: string, seq: number): { moved: boolean; read: number; left: number; bcs: number[] } {
    const was = this.readOf(me);
    const now = Math.min(seq, this.last());
    if (now <= was) return { moved: false, read: was, left: this.unread(me), bcs: [] };
    const bcs = this.sql.all<{ bc: number }>(`SELECT DISTINCT json_extract(meta, '$.bc') AS bc FROM msgs WHERE seq > ? AND seq <= ? AND by_sub <> ? AND meta LIKE '%"bc"%'`, was, now, me).map((r) => r.bc);
    this.put(`read:${me}`, String(now));
    return { moved: true, read: now, left: this.unread(me), bcs: bcs.filter((x) => Number.isSafeInteger(x)) };
  }

  /** 傳訊息（一次可以好幾則）。names＝成員的名字，引用別人的話時要寫是誰說的。 */
  private send(me: string, list: NewMsg[], reply: number | null, names: Record<string, string>, meta: MsgMeta, at: string): Sent {
    const quoted = reply === null ? null : this.one(reply);
    const quote: ChatReply | undefined = quoted && !metaOf(quoted.meta).recalled ? { seq: quoted.seq, name: names[quoted.by_sub] ?? "", text: chatPreview(quoted) } : undefined;
    const out: RoomMsg[] = [];
    const was = this.last();
    let seq = was;
    for (const m of list.slice(0, 50)) {
      const had = m.cid ? this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE cid = ?`, m.cid)[0] : undefined;
      if (had) {
        out.push(had);
        continue;
      }
      this.add(++seq, me, m, { ...meta, ...m.meta, ...(quote ? { reply: quote } : {}) }, at);
      out.push(this.one(seq)!);
    }
    // 自己傳的＝自己讀過；重送舊的不可以把讀到的位置往回拉。
    const top = Math.max(0, ...out.map((m) => m.seq));
    if (top > this.readOf(me)) this.put(`read:${me}`, String(top));
    return { msgs: out, fresh: seq - was, unread: this.allUnread() };
  }

  /**
   * 群發：會員打開 App 時才把這一次放進他的對話。同一次只放一次；文字改過就換掉那一則（p＝第幾段，0＝文字）。
   * only＝只處理「修改」，沒放過的不放。
   */
  private bcast(me: string, bc: number, list: NewMsg[], meta: MsgMeta, at: string, only: boolean): { added: RoomMsg[]; edited: RoomMsg | null; wasLast: boolean; unread: Record<string, number> } {
    const out = { added: [] as RoomMsg[], edited: null as RoomMsg | null, wasLast: false };
    if (bc && list.length) {
      const have = this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE by_sub = ? AND meta IS NOT NULL AND json_extract(meta, '$.bc') = ? ORDER BY seq`, me, bc);
      if (have.length) {
        const want = list.find((x) => !x.p && x.kind === "text");
        const old = have.find((r) => r.kind === "text" && !metaOf(r.meta).p);
        if (want && old && old.body !== want.body && !metaOf(old.meta).recalled) {
          this.sql.run("UPDATE msgs SET body = ? WHERE seq = ?", want.body, old.seq);
          out.edited = this.one(old.seq);
          out.wasLast = old.seq === this.last();
        }
      } else if (!only) {
        const was = this.last();
        let seq = was;
        for (const m of list.slice(0, 20)) {
          this.add(++seq, me, m, { ...meta, bc, p: m.p ?? 0 }, at);
          out.added.push(this.one(seq)!);
        }
        // 發的人這一邊：之前都讀完了才跟著往後移（會員寫來還沒看的，不能因為群發就變成看過）。
        if (this.readOf(me) >= was) this.put(`read:${me}`, String(seq));
      }
    }
    return { ...out, unread: this.allUnread() };
  }

  /** 收回：兩邊改顯示「已收回訊息」，原文留在 meta.recalled 之前的那一列，不刪。 */
  private recall(me: string, seq: number, at: string): { done: boolean; wasLast: boolean; msg: RoomMsg } {
    const r = this.one(seq) ?? no(404, "not_found", "找不到這則訊息");
    if (r.by_sub !== me) return no(403, "not_mine", "只能收回自己傳的訊息");
    const m = metaOf(r.meta);
    if (m.bc) return no(400, "broadcast", "群發的訊息要到「群發」那一頁整批收回");
    if (!m.recalled) this.sql.run("UPDATE msgs SET meta = ? WHERE seq = ?", JSON.stringify({ ...m, recalled: at }), seq);
    return { done: !m.recalled, wasLast: seq === this.last(), msg: this.one(seq)! };
  }

  /** 整筆刪掉、不留痕跡（只有收回廣播用）：只記被刪的編號，讓開著的畫面把它拿掉。只能刪自己傳的。 */
  private erase(me: string, seqs: number[], bc: number | null): { gone: number[]; last: number; lastMsg: RoomMsg | null; unread: Record<string, number> } {
    const hit = [
      ...(seqs.length ? this.sql.all<{ seq: number }>(`SELECT seq FROM msgs WHERE by_sub = ? AND seq IN ${LIST}`, me, JSON.stringify(seqs)) : []),
      ...(bc ? this.sql.all<{ seq: number }>("SELECT seq FROM msgs WHERE by_sub = ? AND meta IS NOT NULL AND json_extract(meta, '$.bc') = ?", me, bc) : []),
    ].map((r) => r.seq);
    const gone = [...new Set(hit)].sort((x, y) => x - y);
    const top = this.last();
    if (gone.length) {
      this.put("top", String(top));
      this.sql.run(`DELETE FROM msgs WHERE seq IN ${LIST}`, JSON.stringify(gone));
      this.put("erased", JSON.stringify([...this.erased(), ...gone].slice(-500)));
    }
    return { gone, last: top, lastMsg: this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs ORDER BY seq DESC LIMIT 1`)[0] ?? null, unread: this.allUnread() };
  }

  /** 這間裡有關鍵字的地方：同一則出現兩次算兩個（畫面用 ︿﹀ 一個一個跳）。 */
  private find(q: string): number[] {
    const key = low(q);
    if (!key) return [];
    return this.sql.all<{ seq: number; body: string }>(`SELECT seq, body FROM msgs WHERE ${HAS} ORDER BY seq LIMIT 1000`, key).flatMap((r) => Array<number>(Math.max(1, low(r.body).split(key).length - 1)).fill(r.seq));
  }

  // ── 帳號合併、備份（只有伺服器自己會叫） ──────────────────────────────

  /** 整間一頁一頁拿出來（備份、合併用）；after＝上一頁最後一則的編號。 */
  private dump(after: number, limit: number) {
    const msgs = this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs WHERE seq > ? ORDER BY seq LIMIT ?`, after, Math.min(limit, 2000));
    const reads = Object.fromEntries(this.sql.all<{ k: string; v: string }>("SELECT k, v FROM kv WHERE k LIKE 'read:%'").map((r) => [r.k.slice(5), Number(r.v) || 0]));
    return { msgs, more: msgs.length === Math.min(limit, 2000), last: this.last(), reads, members: this.members, erased: this.erased() };
  }
  /** 從備份放回來：只有空的房間可以，不會蓋掉現在的訊息。 */
  private fill(b: Record<string, unknown>): { ok: boolean; n: number } {
    const msgs = (Array.isArray(b.msgs) ? b.msgs : []) as RoomMsg[];
    const after = Number(b.after ?? 0);
    if (this.last() !== after) return { ok: false, n: 0 };
    this.init(b.members);
    for (const m of msgs) this.sql.run(`INSERT INTO msgs (${COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, m.seq, m.by_sub, m.kind, m.body, m.ref, m.meta, m.at, m.cid ?? null);
    for (const [k, v] of Object.entries((b.reads ?? {}) as Record<string, number>)) this.put(`read:${k}`, String(v));
    // 後面還有的時候不可以先記最大編號，不然下一頁會以為這間不是空的。
    if (!b.more && Number(b.last ?? 0) > this.last()) this.put("top", String(b.last));
    return { ok: true, n: msgs.length };
  }
  /** 會員編號換了（這間的 from 變成 to）。做第二次也沒事。 */
  private rename(from: string, to: string): { ok: boolean } {
    if (!from || !to || from === to) return { ok: false };
    if (this.members) {
      this.members = [...new Set(this.members.map((x) => (x === from ? to : x)))].sort();
      this.put("members", JSON.stringify(this.members));
    }
    this.sql.run("UPDATE msgs SET by_sub = ? WHERE by_sub = ?", to, from);
    const r = this.get(`read:${from}`);
    if (r !== null) this.put(`read:${to}`, String(Math.max(Number(r) || 0, this.readOf(to))));
    this.sql.run("DELETE FROM kv WHERE k = ?", `read:${from}`);
    return { ok: true };
  }
  /**
   * 把另一間（同一位對方、被併掉的帳號那一間）的訊息接進來：全部照時間重新排、重新編號，
   * 引用的編號和兩邊讀到的位置一起換。同一間只會併一次。
   */
  private absorb(src: string, from: string, to: string, theirs: RoomMsg[], theirReads: Record<string, number>): { last: number; lastMsg: RoomMsg | null; reads: Record<string, number>; unread: Record<string, number> } {
    if (src && !this.get(`absorbed:${src}`)) {
      const swap = (x: string) => (x === from ? to : x);
      const mine = this.sql.all<RoomMsg>(`SELECT ${COLS} FROM msgs ORDER BY seq`);
      const all = [...mine.map((m) => ({ m, side: 0 })), ...theirs.map((m) => ({ m: { ...m, by_sub: swap(m.by_sub) }, side: 1 }))];
      // 同一個時間的：這一間的在前面，同一間照原本的先後。
      all.sort((x, y) => (x.m.at < y.m.at ? -1 : x.m.at > y.m.at ? 1 : x.side - y.side || x.m.seq - y.m.seq));
      const moved = [new Map<number, number>(), new Map<number, number>()];
      all.forEach((x, i) => moved[x.side]!.set(x.m.seq, i + 1));
      const newRead = (side: number, old: number): number => Math.max(0, ...[...moved[side]!].filter(([o]) => o <= old).map(([, now]) => now));
      const reads = new Map((this.members ?? []).map((w) => [w, newRead(0, this.readOf(w))]));
      for (const [w, r] of Object.entries(theirReads)) reads.set(swap(w), Math.max(reads.get(swap(w)) ?? 0, newRead(1, Number(r) || 0)));
      this.sql.run("DELETE FROM msgs");
      const seen = new Set<string>();
      all.forEach(({ m, side }, i) => {
        const meta = metaOf(m.meta);
        if (meta.reply) meta.reply = { ...meta.reply, seq: moved[side]!.get(meta.reply.seq) ?? 0 };
        const cid = m.cid && !seen.has(m.cid) ? m.cid : null;
        if (cid) seen.add(cid);
        this.add(i + 1, m.by_sub, { kind: m.kind, body: m.body, ref: m.ref, cid }, meta, m.at);
      });
      this.sql.run("DELETE FROM kv WHERE k IN ('top', 'erased')");
      this.sql.run("DELETE FROM kv WHERE k = ?", `read:${from}`);
      for (const [w, r] of reads) this.put(`read:${w}`, String(r));
      this.put("era", String(Number(this.get("era") ?? 0) + 1));
      this.put(`absorbed:${src}`, new Date().toISOString());
    }
    const last = this.last();
    return { last, lastMsg: last ? this.one(last) : null, reads: Object.fromEntries((this.members ?? []).map((w) => [w, this.readOf(w)])), unread: this.allUnread() };
  }
}

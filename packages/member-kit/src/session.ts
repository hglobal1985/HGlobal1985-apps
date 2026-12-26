/**
 * App 這一邊的登入（docs/new/04-會員.md）。
 *
 * 正本在會員中心；App 的 sessions 表是抄本，會員中心停了也照常認得人。
 * **登入沒有到期這回事**，只有四種情況會失效：本人登出、強制登出、帳號停用、帳號刪除。
 * 「問不到」（名冊或會員中心沒回答）一律當成還登入著，只標成 unsure。
 */
import type { D1Database, D1PreparedStatement } from "../../shared/src/cloud.ts";
import type { IdClient, Roster, RosterEvent, Viewer, ViewerAnswer } from "./types.ts";
import { IdError } from "./types.ts";

export type SessionRow = { id: string; token_hash: string; member_id: string; card_json: string; card_at: string; created_at: string; seen_on: string; revoked_at: string | null };
/** 每款 App 的資料庫都放這一張表（只有這支程式可以寫）。 */
export const SESSION_SQL = `CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                 -- 會員中心給的登入編號
  token_hash TEXT NOT NULL UNIQUE,     -- 登入串的雜湊（不存原文）
  member_id TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',     -- 給本人看的裝置名稱
  platform TEXT NOT NULL DEFAULT 'web',
  card_json TEXT NOT NULL,             -- 本人最後一次的名片（會員中心沒回答時用）
  card_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  seen_on TEXT NOT NULL,               -- 最後使用的日期
  revoked_at TEXT                      -- 登出的時間；沒有＝有效
);
CREATE INDEX sessions_member ON sessions(member_id);`;

/** 會員中心回答「這個登入還在不在」。 */
export type CheckAnswer = { ok: true; sid: string; answer: ViewerAnswer; createdAt: string } | { ok: false };

export type SessionDeps = { db: D1Database; roster: Pick<Roster, "viewer">; id: Pick<IdClient, "call">; now: string; /** 回應後才做的事。 */ after: (p: Promise<unknown>) => void };
export type SessionResult = {
  /** guest＝沒登入；member＝登入中；unknown＝有登入憑證，但這一刻查不到是誰（不可以叫他重新登入）。 */
  state: "guest" | "member" | "unknown";
  viewer: Viewer | null;
  /** 登入 Cookie 要不要處理：extend＝延長；clear＝已經登出，清掉。 */
  cookie: "extend" | "clear" | null;
  /** 一起查的其他東西（extra）的結果。 */
  extra: unknown[][];
};

export const memberOf = (token: string): string | null => {
  const m = /^([\w-]{1,64})\.([\w-]{20,200})$/.exec(token);
  return m ? m[1]! : null;
};
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const hashToken = async (token: string): Promise<string> => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
const day = (iso: string): string => iso.slice(0, 10);

export const viewerOf = (sid: string, a: Packed, unsure = false): Viewer => ({ ...a.card, sid, unsure, needsSetup: a.needsSetup, waiting: a.waiting, badgeSet: a.badgeSet, ...(a.helper ? { helper: true as const } : {}) });

/** 名冊說這個登入已經失效了嗎（四種情況都在這裡）。 */
export function ended(row: Pick<SessionRow, "id" | "created_at">, a: ViewerAnswer): boolean {
  if (a.card.state !== "ok") return true; // 停用、刪除
  if (a.signedOut.includes(row.id)) return true; // 這一台被登出
  return !!a.signedOutBefore && row.created_at < a.signedOutBefore; // 全部登出、強制登出
}

const insert = (d: SessionDeps, hash: string, sid: string, a: ViewerAnswer, createdAt: string, device = "", platform = "web"): D1PreparedStatement =>
  d.db
    .prepare("INSERT INTO sessions (id, token_hash, member_id, device, platform, card_json, card_at, created_at, seen_on, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT(id) DO UPDATE SET token_hash = excluded.token_hash, member_id = excluded.member_id, card_json = excluded.card_json, card_at = excluded.card_at, revoked_at = NULL")
    .bind(sid, hash, a.card.id, device, platform, packCard(a), d.now, createdAt, day(d.now));
const packCard = (a: ViewerAnswer): string => JSON.stringify({ card: a.card, needsSetup: a.needsSetup, waiting: a.waiting, badgeSet: a.badgeSet, helper: a.helper });

/** 剛登入成功：存一份抄本。 */
export async function saveSession(d: SessionDeps, token: string, sid: string, a: ViewerAnswer, device: string, platform: string): Promise<void> {
  await insert(d, await hashToken(token), sid, a, d.now, device.slice(0, 80), platform).run();
}
/** 本人登出：抄本先標記，再請會員中心把正本也結束（問不到就靠之後的紀錄補上）。 */
export async function endSession(d: SessionDeps, token: string): Promise<void> {
  await d.db.prepare("UPDATE sessions SET revoked_at = ? WHERE token_hash = ?").bind(d.now, await hashToken(token)).run();
}
/**
 * 名冊的登出事件（signout）：抄本也標成結束。名冊只記最近九十天哪幾台登出過，不標的話，遺失的手機隔很久再打開又會變成登入中。
 * other＝哪一筆登入；沒有＝那個時間以前的全部。
 */
export async function endCopies(db: D1Database, e: Pick<RosterEvent, "member" | "other" | "at">): Promise<void> {
  const mine = e.other ? db.prepare("UPDATE sessions SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL").bind(e.at, e.other) : db.prepare("UPDATE sessions SET revoked_at = ?1 WHERE member_id = ?2 AND created_at < ?1 AND revoked_at IS NULL").bind(e.at, e.member);
  await mine.run();
}

/**
 * 認出這個請求是誰。extra＝同一趟資料庫一起查的東西（省一次來回）。
 * 正常情況只有「一趟資料庫」和「一次名冊」，兩個同時進行。
 */
export async function readSession(d: SessionDeps, token: string | null, extra: D1PreparedStatement[] = []): Promise<SessionResult> {
  const guess = token ? memberOf(token) : null;
  if (!token || !guess) return { state: "guest", viewer: null, cookie: token ? "clear" : null, extra: extra.length ? (await d.db.batch(extra)).map((r) => r.results) : [] };
  const hash = await hashToken(token);
  const [found, early] = await Promise.all([
    d.db.batch([d.db.prepare("SELECT id, token_hash, member_id, card_json, card_at, created_at, seen_on, revoked_at FROM sessions WHERE token_hash = ?").bind(hash), ...extra]),
    ask(d, guess),
  ]);
  const row = (found[0]!.results as SessionRow[])[0] ?? null;
  const more = found.slice(1).map((r) => r.results);
  const guest = (cookie: SessionResult["cookie"]): SessionResult => ({ state: "guest", viewer: null, cookie, extra: more });
  if (row?.revoked_at) return guest("clear");
  if (!row) return { ...(await adopt(d, token, hash)), extra: more };

  // 帳號合併過：抄本上的會員編號才是對的。
  const answer = row.member_id === guess ? early : await ask(d, row.member_id);
  if (answer === "down") return { state: "member", viewer: fromCard(row, true), cookie: null, extra: more };
  const sure = answer ?? (await confirm(d, token));
  if (sure === "down") return { state: "member", viewer: fromCard(row, true), cookie: null, extra: more };
  if (sure === null || ended(row, sure)) {
    d.after(d.db.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").bind(d.now, row.id).run());
    return guest("clear");
  }
  const today = day(d.now);
  const old = cardIn(row);
  const changed = old?.card.id !== sure.card.id || old.card.ver !== sure.card.ver || old.needsSetup !== sure.needsSetup || day(row.card_at) !== today;
  // 會員編號不在這裡改：併過去的帳號，名冊會自己指到留下來的那一個。App 搬資料（合併事件）時才改，拆回時才知道要還給誰。
  if (changed) d.after(d.db.prepare("UPDATE sessions SET card_json = ?, card_at = ?, seen_on = ? WHERE id = ?").bind(packCard(sure), d.now, today, row.id).run());
  return { state: "member", viewer: viewerOf(row.id, sure), cookie: row.seen_on !== today ? "extend" : null, extra: more };
}

/** 問名冊：down＝問不到；null＝名冊說沒有這個人。 */
const ask = (d: SessionDeps, id: string): Promise<ViewerAnswer | null | "down"> => d.roster.viewer(id).catch(() => "down" as const);
/** 名冊說沒有這個人時，再問一次會員中心才算數（名冊可能還沒更新到）。 */
async function confirm(d: SessionDeps, token: string): Promise<ViewerAnswer | null | "down"> {
  const r = await check(d, token);
  return r === "down" ? "down" : r.ok ? r.answer : null;
}
async function check(d: SessionDeps, token: string): Promise<CheckAnswer | "down"> {
  try {
    return await d.id.call<CheckAnswer>("session/check", {}, token);
  } catch (e) {
    // 只有明確拒絕（401）才算登出。404 只會是「會員中心還沒有這個功能」（例如兩邊的版本差了一版），不可以把人登出
    return e instanceof IdError && e.status === 401 ? { ok: false } : "down";
  }
}
/** App 不認得這個登入（剛在別款 App 登入、抄本不見了）：會員中心認得就補一份抄本。 */
async function adopt(d: SessionDeps, token: string, hash: string): Promise<Omit<SessionResult, "extra">> {
  const r = await check(d, token);
  if (r === "down") return { state: "unknown", viewer: null, cookie: null };
  if (!r.ok || ended({ id: r.sid, created_at: r.createdAt }, r.answer)) return { state: "guest", viewer: null, cookie: "clear" };
  await insert(d, hash, r.sid, r.answer, r.createdAt).run();
  return { state: "member", viewer: viewerOf(r.sid, r.answer), cookie: "extend" };
}
type Packed = Pick<ViewerAnswer, "card" | "needsSetup" | "waiting" | "badgeSet" | "helper">;
const cardIn = (row: SessionRow): Packed | null => {
  try {
    return JSON.parse(row.card_json) as Packed;
  } catch {
    return null;
  }
};
const fromCard = (row: SessionRow, unsure: boolean): Viewer | null => {
  const c = cardIn(row);
  return c ? viewerOf(row.id, c, unsure) : null;
};

/** 只能用一次的代碼（走到一半的登入、通行碼、搬到主畫面的通行證…）。資料庫只存雜湊。 */
import { type Ctx, later } from "../env.ts";
import { hashSecret, randomToken } from "../lib/crypto.ts";
import { batch, row, type Stmt, st } from "../lib/db.ts";

export type CodeKind =
  /** 正在 LINE／Google／Apple 那邊登入。 */ | "flow"
  /** 第一次看到的登入方式，等他回答「以前來過嗎」。 */ | "newcomer"
  /** 換了瀏覽器才回來，等他按「是我」。 */ | "confirm"
  /** 給 App 換登入的通行碼（60 秒）。 */ | "pass"
  /** 已經登入的人要加一種登入方式。 */ | "link"
  /** 搬到主畫面圖示（24 小時）、換到另一個瀏覽器（10 分鐘）。 */ | "install" | "switch"
  /** 舊接法：登入前拿的隨機字、共用登入的交換碼。 */ | "nonce" | "sso-adopt" | "sso-check"
  /** 後台按指紋的題目。 */ | "challenge";

/** at＝什麼時候開始的。 */
export type Code<T = Record<string, unknown>> = { member: string | null; app: string | null; data: T; at: string };
export type NewCode = { kind: CodeKind; seconds: number; member?: string | null; app?: string | null; data?: unknown; /** 自己指定代碼（題目類）；沒給就產生一個。 */ code?: string };

/** 產生代碼和要寫進保險箱的那一句（和別的寫入放同一批）。 */
export async function makeCode(c: Ctx, v: NewCode): Promise<{ code: string; stmt: Stmt }> {
  const code = v.code ?? randomToken();
  return { code, stmt: st("INSERT INTO codes (hash, kind, member_id, app, data_json, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)", await hashSecret(code), v.kind, v.member ?? null, v.app ?? null, JSON.stringify(v.data ?? {}), c.at, later(c, v.seconds)) };
}
export async function putCode(c: Ctx, v: NewCode): Promise<string> {
  const { code, stmt } = await makeCode(c, v);
  await batch(c.vault, [stmt]);
  return code;
}

type Raw = { member_id: string | null; app: string | null; data_json: string; created_at: string };
const open = <T>(x: Raw | null): Code<T> | null => (x ? { member: x.member_id, app: x.app, data: JSON.parse(x.data_json) as T, at: x.created_at } : null);
const looksRight = (code: unknown): code is string => typeof code === "string" && code.length >= 16 && code.length <= 200;

/** 用掉一個代碼。兩個人同時拿同一個來，也只有一個會成功。過期、用過、不是這一種、不是這款 App 的，一律 null。 */
export async function takeCode<T = Record<string, unknown>>(c: Ctx, kind: CodeKind, code: unknown, app?: string): Promise<Code<T> | null> {
  if (!looksRight(code)) return null;
  const mine = app === undefined ? "" : " AND app = ?";
  return open<T>(await row<Raw>(c.vault, `UPDATE codes SET used_at = ? WHERE hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?${mine} RETURNING member_id, app, data_json, created_at`, c.at, await hashSecret(code), kind, c.at, ...(app === undefined ? [] : [app])));
}
/** 只看不用掉；used＝連用過的也看（同一個網址按了兩次時，用來接回剛才那一次）。 */
export async function peekCode<T = Record<string, unknown>>(c: Ctx, kind: CodeKind, code: unknown, used = false): Promise<Code<T> | null> {
  if (!looksRight(code)) return null;
  return open<T>(await row<Raw>(c.vault, `SELECT member_id, app, data_json, created_at FROM codes WHERE hash = ? AND kind = ? AND expires_at > ?${used ? "" : " AND used_at IS NULL"}`, await hashSecret(code), kind, c.at));
}

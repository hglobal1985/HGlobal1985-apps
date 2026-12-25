/**
 * 登入的正本。四種登入放同一張表：new 新的登入、app 舊接法的長期憑證、shared 這個瀏覽器（或這支手機）共用的登入、web 會員中心舊網頁的登入。
 * 登入沒有到期這回事。會結束只有四種情況：本人登出、停用、強制登出、刪除帳號，全部走這個檔案的 endAll／endGroups。
 */
import type { Ctx } from "../env.ts";
import { hashSecret, newUuid, randomToken, same, SECRET, splitToken } from "../lib/crypto.ts";
import { batch, both, event, marks, row, rows, type Stmt, st } from "../lib/db.ts";

export type LoginKind = "new" | "app" | "shared" | "web";
export type Login = {
  id: string; member_id: string; kind: LoginKind; app: string | null; hash: string; hash2: string | null; shared: string | null; scope: string | null;
  device: string | null; platform: string | null; how: string | null; auth_at: string; stepup_at: string | null; created_at: string; seen_at: string; ended_at: string | null; ended_why: string | null;
};
/** logout 登出這台、all 登出全部、off 停用、forced 後台強制登出、deleted 刪除帳號、switch 這個瀏覽器換了一個人。 */
export type EndWhy = "logout" | "all" | "off" | "forced" | "deleted" | "switch";
/** 從別的地方帶過來的登入，不算「剛剛確認過是本人」。 */
export const NEVER = "1970-01-01T00:00:00.000Z";
const LIVE = "ended_at IS NULL";
/** 共用登入有兩把：瀏覽器 Cookie 那一把、給 App 的那一把。App 還沒來拿時，第二把先放這個開頭的字，誰都對不上。 */
const UNCLAIMED = "none:";

export type NewLogin = { member: string; kind: LoginKind; app?: string | null; shared?: string | null; scope?: string | null; device?: string | null; platform?: string | null; how: string; authAt?: string; /** shared：這一把放在瀏覽器的 Cookie（另一把給 App 的還沒有人拿）。 */ cookie?: boolean };
/**
 * 開一筆登入。new 的登入串是「會員編號.隨機碼」（App 一拿到就能同時去問名冊），其他是「登入編號.隨機碼」。
 * 回要寫進保險箱的那一句，叫的人把它和其他寫入放同一批。
 */
export async function makeLogin(c: Ctx, v: NewLogin): Promise<{ id: string; token: string; stmt: Stmt }> {
  const id = newUuid(c.now.getTime());
  const secret = randomToken();
  const token = `${v.kind === "new" ? v.member : id}.${secret}`;
  const hash = await hashSecret(v.kind === "new" ? token : secret);
  const stmt = st(
    "INSERT INTO logins (id, member_id, kind, app, hash, hash2, shared, scope, device, platform, how, auth_at, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, v.member, v.kind, v.app ?? null, v.cookie ? `${UNCLAIMED}${id}` : hash, v.cookie ? hash : null, v.shared ?? null, v.scope ?? null, v.device ?? null, v.platform ?? null, v.how, v.authAt ?? c.at, c.at, c.at,
  );
  return { id, token, stmt };
}

/** 新的登入串是誰的（已經結束的也回，才說得清楚是「登出了」還是「沒看過」）。 */
export async function findNew(c: Ctx, token: unknown, app: string): Promise<Login | null> {
  if (typeof token !== "string" || token.length < 40 || token.length > 200) return null;
  return row<Login>(c.vault, "SELECT * FROM logins WHERE hash = ? AND kind = 'new' AND app = ?", await hashSecret(token), app);
}
/** 舊接法的長期憑證、共用登入：編號找得到、密碼對、還沒結束才算。via＝拿的是 App 那一把還是瀏覽器 Cookie 那一把。 */
export async function findOld(c: Ctx, token: unknown, kind: "app" | "shared" | "web", via: "token" | "cookie" = "token"): Promise<Login | null> {
  const t = splitToken(token);
  // 舊會員中心網頁的登入只有一串隨機碼，前面沒有編號：用雜湊找，搬過來的人才不用重新登入
  if (!t) return kind === "web" && typeof token === "string" && SECRET.test(token) ? row<Login>(c.vault, `SELECT * FROM logins WHERE hash = ? AND kind = 'web' AND ${LIVE}`, await hashSecret(token)) : null;
  const x = await row<Login>(c.vault, `SELECT * FROM logins WHERE id = ? AND kind = ? AND ${LIVE}`, t.id, kind);
  if (!x) return null;
  const hash = await hashSecret(t.secret);
  // app：換號以前的上一把也收，會員才不會因為「新的那一把沒存到」被登出
  const good = kind === "app" ? [x.hash, x.hash2] : [via === "token" ? x.hash : x.hash2];
  return good.some((g) => g && same(hash, g)) ? x : null;
}
export const liveById = (c: Ctx, id: string, kind: LoginKind): Promise<Login | null> => row<Login>(c.vault, `SELECT * FROM logins WHERE id = ? AND kind = ? AND ${LIVE}`, id, kind);

/** 給這個瀏覽器一把新的 Cookie（同一筆共用登入；原本的 Cookie 就不能用了）。 */
export async function cookieFor(c: Ctx, id: string): Promise<{ token: string; stmt: Stmt }> {
  const secret = randomToken();
  return { token: `${id}.${secret}`, stmt: st(`UPDATE logins SET hash2 = ? WHERE id = ? AND kind = 'shared' AND ${LIVE}`, await hashSecret(secret), id) };
}
/** App 來拿共用登入的那一把。還沒有人拿過才給，兩個分頁同時來拿也只有一個成功；回 null＝要另外開一筆。 */
export async function claimShared(c: Ctx, id: string): Promise<string | null> {
  const secret = randomToken();
  const hit = await row(c.vault, `UPDATE logins SET hash = ?, seen_at = ? WHERE id = ? AND kind = 'shared' AND hash = ? AND ${LIVE} RETURNING id`, await hashSecret(secret), c.at, id, `${UNCLAIMED}${id}`);
  return hit ? `${id}.${secret}` : null;
}

/** 最後使用時間：一天最多寫一次，不拖慢每一次打開。 */
export function seen(c: Ctx, x: Pick<Login, "id" | "seen_at">): void {
  if (c.now.getTime() - Date.parse(x.seen_at) < 86_400_000) return;
  c.after(batch(c.vault, [st("UPDATE logins SET seen_at = ? WHERE id = ?", c.at, x.id)]));
}

/**
 * 這位會員的登入全部作廢：新的登入、舊憑證、共用登入、會員中心網頁、外站的憑證，還有還沒用掉的通行碼和主畫面通行證。
 * 登出全部、停用、強制登出、刪除帳號都用這一個；回兩邊各要做的幾句，叫的人和自己的寫入放在一起。
 */
export function endAll(c: Ctx, member: string, why: EndWhy): { vault: Stmt[]; roster: Stmt[] } {
  return {
    vault: [
      st(`UPDATE logins SET ended_at = ?, ended_why = ? WHERE member_id = ? AND ${LIVE}`, c.at, why, member),
      st("DELETE FROM codes WHERE member_id = ?", member),
      st("DELETE FROM oauth_codes WHERE member_id = ?", member),
      st("UPDATE oauth_tokens SET ended_at = ? WHERE member_id = ? AND ended_at IS NULL", c.at, member),
    ],
    roster: [st("UPDATE persons SET signed_out_before = ?, updated_at = ? WHERE id = ?", c.at, c.at, member), event(c, "signout", member)],
  };
}

/** 哪幾筆是同一台裝置：共用登入的編號（沒有共用登入的，就是它自己的編號）。 */
export const groupOf = (x: Pick<Login, "id" | "shared">): string => x.shared ?? x.id;

/** 登出某幾台裝置要做的事：那個瀏覽器（或手機）上的每一款 App 一起登出。回登出了幾筆和兩邊各要寫的幾句。 */
export async function endGroupsWork(c: Ctx, member: string, groups: string[], why: EndWhy): Promise<{ n: number; vault: Stmt[]; roster: Stmt[] }> {
  const out = { n: 0, vault: [] as Stmt[], roster: [] as Stmt[] };
  if (!groups.length) return out;
  const live = await rows<Pick<Login, "id" | "kind" | "shared">>(c.vault, `SELECT id, kind, shared FROM logins WHERE member_id = ? AND ${LIVE}`, member);
  const hit = live.filter((x) => groups.includes(x.id) || groups.includes(x.shared ?? ""));
  out.n = hit.length;
  for (let i = 0; i < hit.length; i += 50) {
    const ids = hit.slice(i, i + 50).map((x) => x.id);
    out.vault.push(st(`UPDATE logins SET ended_at = ?, ended_why = ? WHERE id IN (${marks(ids.length)}) AND ${LIVE}`, c.at, why, ...ids));
    out.vault.push(st(`UPDATE oauth_tokens SET ended_at = ? WHERE member_id = ? AND login IN (${marks(ids.length)}) AND ended_at IS NULL`, c.at, member, ...ids));
  }
  // 本人登出：還沒用掉的主畫面通行證、換瀏覽器的代碼都作廢，不然別人拿圖示打開還是他（沒登出的那幾台下次打開網頁會自己換新的）
  if (hit.length && why === "logout") out.vault.push(st("DELETE FROM codes WHERE member_id = ? AND kind IN ('install', 'switch')", member));
  // 新接法的 App 自己有一份抄本：把登出的編號放進名冊，它們下次來問就知道
  out.roster = hit.filter((x) => x.kind === "new").flatMap((x) => [st("INSERT INTO signed_out (sid, member_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", x.id, member, c.at), event(c, "signout", member, x.id)]);
  return out;
}
export async function endGroups(c: Ctx, member: string, groups: string[], why: EndWhy): Promise<number> {
  const w = await endGroupsWork(c, member, groups, why);
  if (w.n) await both(c, "signout", w.vault, w.roster);
  return w.n;
}

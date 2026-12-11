/**
 * Line儲存櫃的會員編號網址（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md）：
 * 網址統一成 /<國碼二碼><會員編號>/LINE（例 /TW9475831/LINE）；夫妻共用同一個編號時，後面加 -1、-2 分別代表兩個人（/TW9475831-1/LINE）。
 * 「#」不能用：瀏覽器不會把 # 後面的字送到伺服器，LINE 裡的連結也會斷掉，所以改用連字號。
 * 編號與代碼一律即時向會員中心查（只放記憶體最多 10 分鐘），不寫進資料庫。
 */
import { lookupPublicCodes, resolvePublicCode } from "../central-lookups.ts";
import type { Env } from "../d1.ts";

/** 網址第二段固定用這個字（大小寫都認）。 */
export const LOCKER_URL_WORD = "LINE";
const CODE_RE = /^([A-Za-z]{2}\d{3,15})(?:-(\d))?$/;

/** 夫妻兩位的先後：用會員編號（sub）排序，固定不變。 */
const ordered = (subs: string[]) => [...subs].sort();

/** 會員 → 網址代碼（TW9475831 或夫妻的 TW9475831-1）；會員中心查不到回 null。 */
export async function lockerCodeOf(env: Env, sub: string): Promise<string | null> {
  const code = (await lookupPublicCodes(env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).get(sub);
  if (!code) return null;
  const subs = ordered(await resolvePublicCode(env.CENTRAL_SERVICE_SECRET, code).catch(() => []));
  const i = subs.indexOf(sub);
  return subs.length > 1 && i >= 0 ? `${code}-${i + 1}` : code;
}
/** 會員 → 儲存櫃網址路徑（TW9475831/LINE）；查不到回 null（畫面改用舊的 /finder/… 網址）。 */
export async function lockerCodePath(env: Env, sub: string): Promise<string | null> {
  const code = await lockerCodeOf(env, sub);
  return code ? `${code}/${LOCKER_URL_WORD}` : null;
}
/** 網址代碼 → 會員。夫妻共用編號又沒寫 -1／-2 時回兩位（subs），讓畫面列出來選。 */
export async function ownersByCode(env: Env, raw: string): Promise<{ sub: string | null; subs: string[]; code: string }> {
  const m = CODE_RE.exec(raw.trim());
  if (!m) return { sub: null, subs: [], code: "" };
  const code = m[1]!.toUpperCase();
  const subs = ordered(await resolvePublicCode(env.CENTRAL_SERVICE_SECRET, code).catch(() => []));
  if (m[2]) return { sub: subs[Number(m[2]) - 1] ?? null, subs: [], code };
  return subs.length === 1 ? { sub: subs[0]!, subs: [], code } : { sub: null, subs, code };
}

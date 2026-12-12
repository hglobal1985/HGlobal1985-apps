/**
 * Line儲存櫃的會員編號網址（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md）：
 * 網址統一成 /<國碼二碼><會員編號>/LINE（例 /TW9475831/LINE）；夫妻共用同一個編號時，後面加 -1、-2 分別代表兩個人（/TW9475831-1/LINE）。
 * 「#」不能用：瀏覽器不會把 # 後面的字送到伺服器，LINE 裡的連結也會斷掉，所以改用連字號。
 * 編號與代碼一律即時向會員中心查（只放記憶體最多 10 分鐘），不寫進資料庫。
 */
import { lookupDisplayName, lookupPublicCodes, resolvePublicCode } from "../central-lookups.ts";
import { sharerPhotos } from "./sharers.ts";
import { normalizeShareKey } from "./locker-share-no.ts";
import { foldersOf, publicFolderIds, rawUrl } from "./locker.ts";
import type { D1Database, Env } from "../d1.ts";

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

/**
 * 儲存櫃網址的分享預覽卡（杜杜龍 2026-12-12）：標題＝「會員暱稱 | 寰宇大學🎓」（字少才不會被截斷）、
 * 縮圖＝這位會員**自己上傳到行動大學的照片**（設定頁的人物照＋在行動大學換過的大頭照），每次開網址隨機一張；
 * **不用 Google 帳號預設的大頭照**，沒有上傳過照片就用全站預設圖。
 * 不是儲存櫃網址、找不到會員、儲存櫃設成「只有自己看」就回 null（用全站預設卡）。
 */
export async function lockerShareCard(env: Env, db: D1Database, path: string, origin: string): Promise<{ title: string; image: string } | null> {
  // 儲存櫃網址，或裡面單一檔案的網址 /TW9475831/2026-k7m4x（舊的 /TW9475831/2026a001 也認）。
  const m = /^\/([A-Za-z]{2}\d{3,15}(?:-\d)?)\/(line(?:\/.*)?|\d{4}-[0-9a-z]{5}|\d{4}[a-z]{1,3}\d{3})$/i.exec(path);
  if (!m) return null;
  const { sub } = await ownersByCode(env, m[1]!);
  if (!sub) return null;
  // 完全公開（訪客也能看）的檔案：預覽卡片直接顯示檔案名稱與檔案本身的圖（影片用預覽圖）；其他公開程度不露出內容（杜杜龍 2026-12-12）。
  const key = normalizeShareKey(m[2]!);
  if (key) {
    const it = await db.prepare(`SELECT name, kind, r2_key, thumb_key, folder_id, public FROM locker_items WHERE owner_sub = ? AND ${key.col} = ?`).bind(sub, key.value).first<{ name: string; kind: string; r2_key: string | null; thumb_key: string | null; folder_id: string; public: number }>();
    if (it && (it.public === 2 || publicFolderIds(await foldersOf(db, sub), 2).has(it.folder_id))) {
      const img = await rawUrl(env, it.thumb_key ?? (it.kind === "image" ? it.r2_key : null)).catch(() => null);
      return { title: `${it.name.replace(/\.txt$/i, "")} | 寰宇大學🎓`, image: img ? `${origin}${img}` : "" };
    }
  }
  const row = await db.prepare("SELECT owner_name, visibility FROM lockers WHERE owner_sub = ?").bind(sub).first<{ owner_name: string; visibility: string }>();
  if (!row) return null;
  const [nick, links, profile] = await Promise.all([
    lookupDisplayName(env.CENTRAL_SERVICE_SECRET, sub).catch(() => ""),
    db.prepare("SELECT name_key FROM sharer_links WHERE member_sub = ?").bind(sub).all<{ name_key: string }>(),
    db.prepare("SELECT avatar, avatar_set_at FROM member_profiles WHERE sub = ?").bind(sub).first<{ avatar: string; avatar_set_at: string | null }>(),
  ]);
  const keys = links.results.map((l) => l.name_key);
  const photos = keys.length ? await sharerPhotos(db, keys).catch(() => null) : null;
  const pool = [...new Set([...(profile?.avatar_set_at && profile.avatar ? [profile.avatar] : []), ...keys.flatMap((k) => photos?.get(k)?.urls ?? [])])];
  const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)]! : "";
  return { title: `${nick || row.owner_name} | 寰宇大學🎓`, image: pick ? (pick.startsWith("/") ? `${origin}${pick}` : /^https:\/\//.test(pick) ? pick : "") : "" };
}

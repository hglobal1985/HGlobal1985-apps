/**
 * Line儲存櫃的會員編號網址（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md）：
 * 網址統一成 /<國碼二碼><會員編號>/LINE（例 /TW9475831/LINE）；夫妻共用同一個編號時，後面加 -1、-2 分別代表兩個人（/TW9475831-1/LINE）。
 * 「#」不能用：瀏覽器不會把 # 後面的字送到伺服器，LINE 裡的連結也會斷掉，所以改用連字號。
 * 編號與代碼一律即時向會員中心查（只放記憶體最多 10 分鐘），不寫進資料庫。
 */
import { lookupLegalNames, lookupPublicCodes, resolvePublicCodeInfo } from "../central-lookups.ts";
import { sharerPhotos } from "./sharers.ts";
import { itemIdByShareKey } from "./locker-share-no.ts";
import { rawUrl } from "./locker.ts";
import { youtubeId } from "./series.ts";
import type { D1Database, Env } from "../d1.ts";
import { FM_OWNER } from "../contract/files.ts";
import { busy } from "./base.ts";

/** 網址第二段固定用這個字（大小寫都認）。 */
export const LOCKER_URL_WORD = "LINE";
const CODE_RE = /^([A-Za-z]{2}\d{3,20})(?:-(\d))?$/;

/** 夫妻兩位的先後：用會員編號（sub）排序，固定不變。 */
const ordered = (subs: string[]) => [...subs].sort();

/** 會員 → 網址代碼（TW9475831 或夫妻的 TW9475831-1）；會員中心查不到回 null。 */
export async function lockerCodeOf(env: Env, sub: string): Promise<string | null> {
  if (sub === FM_OWNER) return null; // 檔案總管不是會員，沒有會員編號網址
  const code = (await lookupPublicCodes(env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).get(sub);
  if (!code) return null;
  const got = await resolvePublicCodeInfo(env.CENTRAL_SERVICE_SECRET, code);
  if (got.unknown) return null; // 會員中心沒有回答：不知道是不是夫妻共用，先不給可能錯的網址
  const subs = ordered(got.subs);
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
  const got = await resolvePublicCodeInfo(env.CENTRAL_SERVICE_SECRET, code);
  if (got.unknown) return busy(); // 會員中心沒有回答：請稍後再試，不可以說「找不到這個人」
  const subs = ordered(got.subs);
  if (m[2]) return { sub: subs[Number(m[2]) - 1] ?? null, subs: [], code };
  return subs.length === 1 ? { sub: subs[0]!, subs: [], code } : { sub: null, subs, code };
}

/**
 * 儲存櫃網址的分享預覽卡（杜杜龍 2026-12-12）：標題＝「會員暱稱 | 寰宇大學🎓」（字少才不會被截斷）、
 * 縮圖＝這位會員**自己上傳到行動大學的照片**（設定頁的人物照＋在行動大學換過的大頭照），每次開網址隨機一張；
 * **不用 Google 帳號預設的大頭照**，沒有上傳過照片就用全站預設圖。
 * 單一檔案的網址（/TW9475831/2026-k7m）：預覽圖一律是檔案本身的圖（不論公開程度）；完全公開／知道連結的：第一行＝檔名、第二行＝「XXX的頻道 | 寰宇大學」（杜杜龍 2026-12-17）。
 * 不是儲存櫃網址、找不到會員就回 null（用全站預設卡）。
 */
export async function lockerShareCard(env: Env, db: D1Database, path: string, origin: string): Promise<{ title: string; image: string; description?: string } | null> {
  // 儲存櫃網址，或裡面單一檔案的網址 /TW9475831/2026-k7m4x（舊的 /TW9475831/2026a001 也認）。
  const m = /^\/([A-Za-z]{2}\d{3,20}(?:-\d)?)\/(line(?:\/.*)?|\d{4}-[0-9a-z]{3,8}|\d{4}[a-z]{1,3}\d{3})$/i.exec(path);
  if (!m) return null;
  const { sub } = await ownersByCode(env, m[1]!);
  if (!sub) return null;
  // 單一檔案的網址：不論公開程度，預覽圖一律用這個檔案本身的圖（照片＝縮圖、影片＝預覽圖；杜杜龍 2026-12-12）。
  // 標題：完全公開＝檔名；其他公開程度＝會員暱稱（下面照舊）。沒有圖的檔案（連結、文件）用會員照片。
  let fileImage = "";
  if (m[2] && !/^line/i.test(m[2])) {
    const id = await itemIdByShareKey(db, sub, m[2]);
    const it = id ? await db.prepare("SELECT name, kind, mime, r2_key, thumb_key, folder_id, level, url FROM locker_items WHERE id = ?").bind(id).first<{ url: string | null; name: string; kind: string; mime: string; r2_key: string | null; thumb_key: string | null; folder_id: string; level: string }>() : null;
    if (it) {
      // 預覽圖要 JPEG／PNG（LINE 看不懂 AVIF／WebP）：縮圖一律是 JPEG；沒有縮圖的照片原檔是 JPEG／PNG 才用。
      const key = it.thumb_key ?? (it.kind === "image" && /jpe?g|png/i.test(it.mime) ? it.r2_key : null);
      // 私密檔案：預覽圖也不給（杜杜龍 2026-12-16：私密真的只有自己）。
      const img = key && it.level !== "private" ? await rawUrl(env, key).catch(() => null) : null;
      fileImage = img ? `${origin}${img}` : "";
      // YouTube 連結沒有自己的縮圖檔：預覽圖用這支影片在 YouTube 的封面（杜杜龍 2026-12-17；換了連結就跟著換）。私密照舊不給。
      const yt = !fileImage && it.level !== "private" && it.url ? youtubeId(it.url) : null;
      if (yt) fileImage = `https://i.ytimg.com/vi/${encodeURIComponent(yt)}/hqdefault.jpg`;
      // 完全公開／知道連結的檔案（杜杜龍 2026-12-17）：第一行＝標題（檔名），第二行＝「XXX的頻道 | 寰宇行動大學 🎓」（杜杜龍 2026-12-17 再改）（XXX＝本名；頻道＝Line儲存櫃）。
      if (it.level === "public" || it.level === "link") {
        const [legal, lk] = await Promise.all([
          lookupLegalNames(env.CENTRAL_SERVICE_SECRET, [sub]).then((m) => m.get(sub) ?? "").catch(() => ""),
          db.prepare("SELECT owner_name FROM lockers WHERE owner_sub = ?").bind(sub).first<{ owner_name: string }>().catch(() => null),
        ]);
        const who = legal || lk?.owner_name || "";
        return { title: it.name.replace(/\.txt$/i, ""), image: fileImage, description: `${who ? `${who}的頻道 | ` : ""}寰宇行動大學 🎓` };
      }
    }
  }
  const row = await db.prepare("SELECT owner_name, visibility FROM lockers WHERE owner_sub = ?").bind(sub).first<{ owner_name: string; visibility: string }>();
  if (!row) return null;
  const [nick, links, profile] = await Promise.all([
    lookupLegalNames(env.CENTRAL_SERVICE_SECRET, [sub]).then((m) => m.get(sub) ?? "").catch(() => ""), // 標題＝本名（杜杜龍 2026-12-12 不用暱稱）
    db.prepare("SELECT name_key FROM sharer_links WHERE member_sub = ?").bind(sub).all<{ name_key: string }>(),
    db.prepare("SELECT avatar, avatar_set_at FROM member_profiles WHERE sub = ?").bind(sub).first<{ avatar: string; avatar_set_at: string | null }>(),
  ]);
  const keys = links.results.map((l) => l.name_key);
  const photos = keys.length ? await sharerPhotos(db, keys).catch(() => null) : null;
  const pool = [...new Set([...(profile?.avatar_set_at && profile.avatar ? [profile.avatar] : []), ...keys.flatMap((k) => photos?.get(k)?.urls ?? [])])];
  const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)]! : "";
  return { title: `${nick || row.owner_name} | 寰宇大學🎓` /* nick＝本名 */, image: fileImage || (pick ? (pick.startsWith("/") ? `${origin}${pick}` : /^https:\/\//.test(pick) ? pick : "") : "") };
}

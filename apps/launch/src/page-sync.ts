import type { D1Database, Env } from "./d1.ts";
import { classifyUrl } from "./link-rules.ts";
import { nextPos, placeOnTop } from "./imports.ts";

/**
 * 同步網頁檔案（杜杜龍 2026-12-08）：讀一個「公開網頁」，把頁面上的檔案連結（PDF、簡報、Word、Excel、壓縮檔…）一個檔案匯成一列教材。
 * 和雲端資料夾同步同一套作法：只存連結（點了開官方網站的檔案），不複製檔案；每週自動檢查一次，有新檔案就自動加進來。
 * - 教材名稱＝檔名去掉副檔名與結尾的上傳時間（「112年度報告_20260211185509.pdf」→「112年度報告」）。
 * - 同名的教材視為同一份：已經有就不重複匯入；官方換了檔案網址（重新上傳）就把連結更新成新的。
 * - 新檔案照網頁上的順序放進指定區塊的最前面（沒指定區塊＝整張卡最前面）。
 */
const short = () => crypto.randomUUID().slice(0, 6);
const FILE_EXT = /\.(pdf|pptx?|docx?|xlsx?|zip|odt|ods|odp|csv)$/i;
const UA = "Mozilla/5.0 (compatible; learn-page-sync/1.0)";

export type PageFile = { title: string; name: string; url: string };

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");

/** 檔名 → 教材名稱：去掉副檔名、結尾的上傳時間戳（_ 加 8～14 位數字）。 */
export const pageFileTitle = (name: string): string =>
  name
    .trim()
    .replace(FILE_EXT, "")
    .replace(/[_\-\s]\d{8,14}$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

/** 從網頁原始碼找出檔案連結（純函式，測試用）：連結文字、title 或網址其中一個看得出是檔案（副檔名）就算。同名只留第一個；一律改成 https。 */
export function parsePageFiles(html: string, pageUrl: string): PageFile[] {
  const out: PageFile[] = [];
  const seen = new Set<string>();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const attrs = m[1] ?? "";
    const href = /\bhref\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
    const raw = decode((href?.[2] ?? href?.[3] ?? "").trim());
    if (!raw || /^(javascript:|mailto:|tel:|#)/i.test(raw)) continue;
    const text = decode((m[2] ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const tAttr = /\btitle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
    const title = decode(tAttr?.[2] ?? tAttr?.[3] ?? "").trim();
    let u: URL;
    try {
      u = new URL(raw, pageUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    u.protocol = "https:";
    const path = (() => {
      try {
        return decodeURIComponent(u.pathname);
      } catch {
        return u.pathname;
      }
    })();
    const name = [text, title.replace(/\(.*$/, "").trim(), path.split("/").pop() ?? ""].find((x) => FILE_EXT.test(x));
    if (!name) continue;
    const t = pageFileTitle(name);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push({ title: t, name, url: u.toString().slice(0, 500) });
  }
  return out;
}

/** 對方網站連不上時的技術原因（寫進「上次結果」給管理員與工程師看，例如逾時、憑證問題）。 */
const why = (e: unknown) => (e instanceof Error ? `${e.name}${e.message ? `：${e.message}` : ""}` : "unknown").slice(0, 80);

async function readPage(url: string): Promise<{ files: PageFile[] } | { error: string }> {
  // 先用 https；連不上（逾時、憑證有問題）再用 http 試一次——有些官方網站的 https 設定不完整，但 http 讀得到。
  const tries = [url, ...(url.startsWith("https://") ? [`http://${url.slice(8)}`] : [])];
  let last = "";
  for (const u of tries) {
    let res: Response;
    try {
      res = await fetch(u, { headers: { "user-agent": UA, accept: "text/html,*/*", "accept-language": "zh-TW,zh;q=0.9" }, signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      last = `連不上這個網頁（對方網站沒有回應：${why(e)}），明天會再試`;
      continue;
    }
    if (!res.ok) {
      last = `網頁讀取失敗（對方回應 ${res.status}），明天會再試`;
      continue;
    }
    const html = (await res.text()).slice(0, 2_000_000);
    return { files: parsePageFiles(html, url) };
  }
  return { error: last };
}

/** 把新教材放到區塊標題的正下方（區塊最前面），維持傳入的順序；找不到區塊就放整張卡最前面。 */
async function placeAtBlockTop(db: D1Database, courseId: string, blockId: string, newIds: string[]): Promise<void> {
  const { results } = await db.prepare("SELECT id FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string }>();
  const fresh = new Set(newIds);
  const rest = results.filter((r) => !fresh.has(r.id)).map((r) => r.id);
  const at = rest.indexOf(blockId);
  if (at < 0) return placeOnTop(db, courseId, newIds);
  const order = [...rest.slice(0, at + 1), ...newIds, ...rest.slice(at + 1)];
  await db.batch([db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId), ...order.map((id, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, id))]);
}

export async function runPageSync(env: Env, syncId: string): Promise<{ imported: number; total: number; note: string }> {
  const db = env.DB;
  const sync = await db.prepare("SELECT url, course_id, block_id FROM page_syncs WHERE id = ?").bind(syncId).first<{ url: string; course_id: string; block_id: string }>();
  if (!sync) return { imported: 0, total: 0, note: "找不到這個同步設定" };
  const finish = async (out: { imported: number; total: number; note: string }) => {
    await db.prepare("UPDATE page_syncs SET last_synced_at = ?, last_imported = ?, last_total = ?, last_note = ? WHERE id = ?").bind(new Date().toISOString(), out.imported, out.total, out.note.slice(0, 600), syncId).run();
    return out;
  };
  const read = await readPage(sync.url);
  if ("error" in read) return finish({ imported: 0, total: 0, note: read.error });
  const total = read.files.length;
  if (!total) return finish({ imported: 0, total: 0, note: "這個網頁上找不到檔案連結（PDF、簡報、文件…）" });
  // 這張卡已經有的連結教材：同名＝同一份（網址換了就更新）。
  const { results: have } = await db
    .prepare("SELECT a.id AS aid, a.link_url AS url, l.title AS title FROM lesson_attachments a JOIN lessons l ON l.id = a.lesson_id WHERE a.course_id = ? AND a.kind = 'link'")
    .bind(sync.course_id)
    .all<{ aid: string; url: string; title: string }>();
  const byTitle = new Map(have.map((r) => [r.title, r]));
  // 只更新「同一個網站」的連結：別的來源剛好同名的教材不動它。
  const sameSite = (a: string, b: string) => {
    try {
      return new URL(a).hostname === new URL(b).hostname;
    } catch {
      return false;
    }
  };
  const moved = read.files.filter((f) => byTitle.has(f.title) && byTitle.get(f.title)!.url !== f.url && sameSite(byTitle.get(f.title)!.url, f.url));
  if (moved.length) await db.batch(moved.map((f) => db.prepare("UPDATE lesson_attachments SET link_url = ? WHERE id = ?").bind(f.url, byTitle.get(f.title)!.aid)));
  const fresh = read.files.filter((f) => !byTitle.has(f.title));
  if (!fresh.length) return finish({ imported: 0, total, note: moved.length ? `沒有新的檔案；${moved.length} 個檔案的網址有更新` : "沒有新的檔案（都已經同步過了）" });
  const pos = await nextPos(db, sync.course_id);
  const ids = fresh.map(() => `${sync.course_id}-${short()}`);
  await db.batch(
    fresh.flatMap((f, i) => [
      db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES (?, ?, ?, ?, 0, 'demo', 'material')").bind(ids[i]!, sync.course_id, pos + i, f.title),
      db
        .prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES (?, ?, ?, ?, 'link', ?, ?, 'system')")
        .bind(crypto.randomUUID(), ids[i]!, sync.course_id, f.title, f.url, classifyUrl({ hostname: new URL(f.url).hostname, pathname: `/${f.name}` })),
    ]),
  );
  // 最新的在最上面（全站規則）：照網頁上的順序放進區塊最前面；沒指定區塊就放整張卡最前面。
  if (sync.block_id) await placeAtBlockTop(db, sync.course_id, sync.block_id, ids);
  else await placeOnTop(db, sync.course_id, ids);
  return finish({ imported: fresh.length, total, note: fresh.map((f) => f.title).join("\n").slice(0, 600) });
}

/** 每週自動同步（跟 YouTube 清單、雲端資料夾共用「自動同步」開關；每次最多 2 份）。還沒同步過的也在這裡跑第一次。 */
export async function processWeeklyPageSyncs(db: D1Database, env: Env, cutoff: string): Promise<number> {
  // 上次沒讀到任何檔案（對方網站連不上、或頁面暫時是空的）的，隔一天就再試，不用等一週。
  const retry = new Date(Date.now() - 86_400_000).toISOString();
  const { results } = await db
    .prepare("SELECT id FROM page_syncs WHERE last_synced_at IS NULL OR last_synced_at < ? OR (last_total = 0 AND last_synced_at < ?) ORDER BY last_synced_at LIMIT 2")
    .bind(cutoff, retry)
    .all<{ id: string }>();
  for (const r of results) await runPageSync(env, r.id);
  return results.length;
}

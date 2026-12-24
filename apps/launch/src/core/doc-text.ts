import type { D1Database, Env } from "../d1.ts";
import { AiStopped, loadSelection } from "../ai-models.ts";
import { ocrBytes } from "../photo-ocr.ts";
import { loadSearchSettings } from "../search-settings.ts";
import { FM_TEXT_MAX, type DocText } from "../contract/files.ts";
import { pausedNow } from "./guard.ts";

/**
 * 文件內容讀字（杜杜龍 2026-12-19「所有的檔案內的文字，都辨識並納入文字辨識資料庫，作為日後搜尋用途的資料來源，尤其是簡報類、文件類的每一頁」
 * 「簡報中的插圖也要列入文字圖片辨識」「辨識結果要列入預覽頁的逐字稿分頁中」「使用的 AI 模型要依據我後台切換的為主」）。
 * 檔案下載與 Line雲端頻道共用同一套（不分 owner）。規則見 docs/rules/file-manager.md「文件內容讀字」。
 *
 * 兩步：
 * 1. 讀頁（免費）：檔案交給轉檔容器（服務綁定 CONVERT，apps/convert 的 POST /text），讀出每一頁的文字（doc_pages），
 *    以及值得讀字的圖（夠大的插圖；幾乎沒有字的頁整頁畫成圖）。圖先暫存在 R2 的 docimg/<指紋>.jpg，記在 doc_imgs／ocr_cache。
 * 2. 讀圖（用 AI，跟著後台 AI 模式：Claude 或 Cloudflare；額度用完自動切回免費模型）：ocr_cache 排隊的圖一張一張讀，
 *    同一張圖（同一個 Logo、同一張插圖）全站只讀一次，讀完刪掉暫存圖。
 * 每一步做完都重組這個檔案的搜尋文字（file_text.body＝每一頁文字＋插圖文字），清單搜尋與 Line雲端頻道搜尋都找得到。
 * 什麼時候做：10 分鐘排程、上傳完成的背景佇列（doc-cover 同一批）；讀字的開關在「設定 › 搜尋與 AI 設定 › 文件插圖讀字」（docOcrEnabled）。
 */
export const DOC_TEXT_RE = /\.(pdf|pptx?|ppsx?|potx?|docx?|dotx?|xlsx?|rtf|odp|odt|ods)$/i;
const EXT_SQL = ["pdf", "ppt", "pptx", "pps", "ppsx", "pot", "potx", "doc", "docx", "dot", "dotx", "xls", "xlsx", "rtf", "odp", "odt", "ods"].map((e) => `lower(i.name) LIKE '%.${e}'`).join(" OR ");
const PAGE_MAX = 5000; // 一頁最多存幾個字
const IMG_PREFIX = "docimg/";

type Got = { pages: number; items: { n: number; text: string; imgs: { h: string; b64?: string; page?: boolean }[] }[] };
/** 轉檔程式（測試時換成假的）：檔案內容 → 每頁文字與圖。 */
export type DocReader = (body: ReadableStream | ArrayBuffer, size: number, ext: string) => Promise<Got>;

const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";

function containerReader(env: Env): DocReader | null {
  if (!env.CONVERT) return null;
  return async (body, size, ext) => {
    const res = await env.CONVERT!.fetch(`https://convert/text?ext=${ext}&lane=1`, { method: "POST", body, headers: { "content-length": String(size) } }).catch(() => null);
    if (res?.ok) return (await res.json()) as Got;
    // 這份檔案自己的問題（格式不對、太大、讀不懂、504＝轉超過 150 秒）：算這份失敗一次，兩次就不再試。
    // 以前 504 也當成「轉檔伺服器忙」、不算失敗，同一份太大的簡報就每 10 分鐘重轉一次、永遠排在最前面，後面的檔案都輪不到
    // （2026-12-20～23 共 565 次 504，杜杜龍 2026-12-23 交代查）。
    const own = !!res && [400, 413, 422, 504].includes(res.status);
    throw Object.assign(Error(`轉檔失敗 ${res?.status ?? "連線中斷"}`), { code: own || (await converterAlive(env)) ? "bad" : "busy" });
  };
}
/** 其他錯誤時問一下轉檔伺服器活著沒有：活著＝是這份檔案把它弄壞的（算這份失敗一次），沒有回應＝伺服器真的忙或在重開（不算）。 */
async function converterAlive(env: Env): Promise<boolean> {
  return env.CONVERT!.fetch("https://convert/health?lane=1", { signal: AbortSignal.timeout(20_000) })
    .then((r) => r.status < 500)
    .catch(() => false);
}

/** 還在排隊讀頁的檔案數、還在排隊讀字的圖數（後台顯示用）。 */
export async function docTextStatus(db: D1Database): Promise<{ docs: number; imgs: number; done: number }> {
  const [a, b, c] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM locker_items i WHERE i.kind = 'file' AND i.dtext IN (0, -1) AND (${EXT_SQL})`).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM ocr_cache WHERE status = ''").first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM locker_items WHERE dtext = 1").first<{ n: number }>(),
  ]);
  return { docs: a?.n ?? 0, imgs: b?.n ?? 0, done: c?.n ?? 0 };
}

/** 第一步：讀頁。一次最多 limit 份（每份可能要一兩分鐘）。 */
export async function readDocPages(env: Env, o: { limit?: number; budgetMs?: number; reader?: DocReader } = {}): Promise<{ done: number; failed: number }> {
  const db = env.DB;
  const reader = o.reader ?? containerReader(env);
  if (!reader || !env.MEDIA) return { done: 0, failed: 0 };
  const until = Date.now() + (o.budgetMs ?? 120_000);
  const { results } = await db
    .prepare(`SELECT i.id, i.name, COALESCE(b.r2_key, i.r2_key) AS key FROM locker_items i LEFT JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.kind = 'file' AND i.dtext IN (0, -1) AND (${EXT_SQL}) ORDER BY i.dtext DESC, i.created_at DESC LIMIT ?`)
    .bind(o.limit ?? 2)
    .all<{ id: string; name: string; key: string | null }>();
  let done = 0;
  let failed = 0;
  for (const r of results) {
    if (Date.now() > until || (await pausedNow())) break;
    // 先記一次失敗（中途當掉也算一次），做完再改成 1
    await db.prepare("UPDATE locker_items SET dtext = dtext - 1 WHERE id = ?").bind(r.id).run();
    const obj = r.key ? await env.MEDIA.get(r.key) : null;
    if (!obj) {
      await db.prepare("UPDATE locker_items SET dtext = -9 WHERE id = ?").bind(r.id).run();
      failed++;
      continue;
    }
    let got: Got;
    try {
      got = await reader(obj.body, obj.size, extOf(r.name));
    } catch (e) {
      console.error("doc text", r.id, e instanceof Error ? e.message.slice(0, 200) : "error");
      if ((e as { code?: string }).code === "busy") {
        await db.prepare("UPDATE locker_items SET dtext = dtext + 1 WHERE id = ?").bind(r.id).run(); // 容器忙：不算這份的錯
        break;
      }
      failed++;
      continue;
    }
    await saveDocPages(env, r.id, got);
    done++;
  }
  return { done, failed };
}

async function saveDocPages(env: Env, id: string, got: Got): Promise<void> {
  const db = env.DB;
  const imgs = got.items.flatMap((p) => p.imgs.map((m) => ({ ...m, n: p.n })));
  const hashes = [...new Set(imgs.map((m) => m.h))];
  const known = new Set<string>();
  for (let i = 0; i < hashes.length; i += 80) {
    const ch = hashes.slice(i, i + 80);
    const { results } = await db.prepare(`SELECT hash FROM ocr_cache WHERE hash IN (${ch.map(() => "?").join(",")})`).bind(...ch).all<{ hash: string }>();
    for (const x of results) known.add(x.hash);
  }
  // 沒讀過的圖：暫存到 R2，排進讀字佇列
  const fresh = imgs.filter((m) => m.b64 && !known.has(m.h));
  for (const m of fresh) {
    known.add(m.h);
    const bytes = Uint8Array.from(atob(m.b64!), (c) => c.charCodeAt(0));
    await env.MEDIA!.put(`${IMG_PREFIX}${m.h}.jpg`, bytes.buffer as ArrayBuffer, { httpMetadata: { contentType: "image/jpeg" } });
  }
  const stmts = [
    db.prepare("DELETE FROM doc_pages WHERE item_id = ?").bind(id),
    db.prepare("DELETE FROM doc_imgs WHERE item_id = ?").bind(id),
    ...got.items.map((p) => db.prepare("INSERT INTO doc_pages (item_id, page, text) VALUES (?, ?, ?)").bind(id, p.n, p.text.slice(0, PAGE_MAX))),
    ...fresh.map((m) => db.prepare("INSERT OR IGNORE INTO ocr_cache (hash, r2_key) VALUES (?, ?)").bind(m.h, `${IMG_PREFIX}${m.h}.jpg`)),
    ...imgs.filter((m) => known.has(m.h)).map((m) => db.prepare("INSERT OR IGNORE INTO doc_imgs (item_id, page, hash, whole) VALUES (?, ?, ?, ?)").bind(id, m.n, m.h, m.page ? 1 : 0)),
    db.prepare("UPDATE locker_items SET dtext = 1, dtext_pages = ? WHERE id = ?").bind(got.pages, id),
  ];
  for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
  await rebuildSearchText(db, id);
}

/** 第二步：讀圖裡的字。一次最多 limit 張；額度用完（AiStopped）或關閉就停。 */
export async function readDocImages(env: Env, o: { limit?: number; budgetMs?: number } = {}): Promise<{ done: number; failed: number }> {
  const db = env.DB;
  if (!env.AI || !env.MEDIA) return { done: 0, failed: 0 };
  const st = await loadSearchSettings(db);
  if (st.docOcrEnabled === false) return { done: 0, failed: 0 };
  const until = Date.now() + (o.budgetMs ?? 60_000);
  const { results } = await db.prepare("SELECT hash, r2_key FROM ocr_cache WHERE status = '' ORDER BY tries, at LIMIT ?").bind(o.limit ?? 6).all<{ hash: string; r2_key: string | null }>();
  if (!results.length) return { done: 0, failed: 0 };
  const model = (await loadSelection(db)).photo_ocr!;
  const maxTokens = Number(st.photoOcrMaxTokens ?? 600);
  let done = 0;
  let failed = 0;
  for (const r of results) {
    if (Date.now() > until || (await pausedNow())) break;
    const obj = r.r2_key ? await env.MEDIA.get(r.r2_key) : null;
    if (!obj) {
      await db.prepare("UPDATE ocr_cache SET status = 'failed' WHERE hash = ?").bind(r.hash).run();
      failed++;
      continue;
    }
    const bytes = new Uint8Array(await new Response(obj.body).arrayBuffer());
    let res;
    try {
      res = await ocrBytes(env, db, model, bytes, "image/jpeg", maxTokens);
    } catch (e) {
      if (e instanceof AiStopped) break;
      throw e;
    }
    if (res.status === "retry") {
      await db.prepare("UPDATE ocr_cache SET tries = tries + 1, status = CASE WHEN tries >= 2 THEN 'failed' ELSE '' END WHERE hash = ?").bind(r.hash).run();
      continue;
    }
    const ok = res.status === "done";
    const text = res.status === "done" ? res.text.slice(0, 3000) : "";
    await db.prepare("UPDATE ocr_cache SET status = ?, text = ?, model = ?, tries = tries + 1, at = ? WHERE hash = ?").bind(ok ? "done" : "failed", text, model, new Date().toISOString(), r.hash).run();
    await env.MEDIA.delete(r.r2_key!).catch(() => undefined);
    ok ? done++ : failed++;
    const { results: items } = await db.prepare("SELECT DISTINCT item_id FROM doc_imgs WHERE hash = ?").bind(r.hash).all<{ item_id: string }>();
    for (const it of items) await rebuildSearchText(db, it.item_id);
  }
  return { done, failed };
}

/** 這個檔案的每一頁（文字＋插圖讀出的字），預覽頁「逐字稿」分頁用。 */
export async function docTextOf(db: D1Database, id: string): Promise<DocText | null> {
  const it = await db.prepare("SELECT dtext, dtext_pages FROM locker_items WHERE id = ?").bind(id).first<{ dtext: number; dtext_pages: number }>();
  if (!it) return null;
  if (it.dtext !== 1) return { status: it.dtext <= -2 ? "failed" : "queued", total: 0, pending: 0, pages: [] };
  const [pages, imgs] = await Promise.all([
    db.prepare("SELECT page, text FROM doc_pages WHERE item_id = ? ORDER BY page").bind(id).all<{ page: number; text: string }>(),
    db.prepare("SELECT d.page, d.hash, d.whole, c.status, c.text FROM doc_imgs d LEFT JOIN ocr_cache c ON c.hash = d.hash WHERE d.item_id = ? ORDER BY d.page").bind(id).all<{ page: number; hash: string; whole: number; status: string | null; text: string | null }>(),
  ]);
  const byPage = new Map<number, string[]>();
  let pending = 0;
  for (const m of imgs.results) {
    if (!m.status) pending++;
    const t = (m.text ?? "").trim();
    if (m.status === "done" && t) byPage.set(m.page, [...(byPage.get(m.page) ?? []), ...(byPage.get(m.page)?.includes(t) ? [] : [t])]);
  }
  return {
    status: "done",
    total: it.dtext_pages,
    pending,
    pages: pages.results.map((p) => ({ n: p.page, text: p.text, ocr: byPage.get(p.page) ?? [] })).filter((p) => p.text.trim() || p.ocr.length),
  };
}

/** 重組搜尋用的文字（file_text.body）：每一頁文字＋插圖文字，空白收成一格。 */
export async function rebuildSearchText(db: D1Database, id: string): Promise<void> {
  const d = await docTextOf(db, id);
  if (!d || d.status !== "done") return;
  const body = d.pages
    .map((p) => [p.text, ...p.ocr].join(" "))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, FM_TEXT_MAX);
  if (!body) return;
  await db.prepare("INSERT INTO file_text (item_id, body, at) VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET body = excluded.body, at = excluded.at").bind(id, body, new Date().toISOString()).run();
}

/** 檔案刪掉（永久刪除）時一起清掉。 */
export function forgetDocText(db: D1Database, ids: string[]) {
  return ids.flatMap((id) => [db.prepare("DELETE FROM doc_pages WHERE item_id = ?").bind(id), db.prepare("DELETE FROM doc_imgs WHERE item_id = ?").bind(id)]);
}

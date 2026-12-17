/**
 * 逐字稿全文搜尋（杜杜龍 2026-12-17「所有的逐字稿，都要可於站內被搜尋檢索」）。
 * - 課程教材的逐字稿（批次轉的 media_tr_parts、單支轉的 lesson_transcript_parts）：併進全站搜尋的「其他項目」，標籤「逐字稿」，
 *   副標顯示命中那一句的前後文與大約在第幾分鐘；點了直接播放那支教材。只找已上架、非「只限網址」的課程；有沒有權限由路由照課程鎖頭處理。
 * - Line儲存櫃檔案的逐字稿：在儲存櫃自己的搜尋裡找（core/locker-search.ts 用這裡的 lockerTranscriptMatch），權限照檔案原本的「誰看得到」。
 * 找法＝字面比對（每個關鍵字都要出現在同一分鐘的文字裡），不花 AI 額度。
 */
import type { D1Database } from "../d1.ts";
import type { Hit } from "../search-sources.ts";

const PUBLIC = "c.status = 'published' AND c.view_scope NOT IN ('link_login', 'link_guest')";
const likeEsc = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);
const enc = encodeURIComponent;
const pub = (key: string | null | undefined, v = 0) => (key ? `/api/v2/media/pub?k=${enc(key)}&v=${v}` : null);
export const searchTerms = (q: string) => q.trim().slice(0, 100).split(/\s+/).filter((t) => t.length >= 1).slice(0, 5);

/** 命中文字的前後文（前 16 字、後 44 字）。 */
export function snippetOf(text: string, terms: string[]): string {
  const low = text.toLowerCase();
  const at = terms.map((t) => low.indexOf(t.toLowerCase())).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const from = Math.max(0, at - 16);
  return `${from ? "…" : ""}${text.slice(from, at + 44).replace(/\s+/g, " ").trim()}${at + 44 < text.length ? "…" : ""}`;
}
const minuteText = (part: number) => (part > 0 ? `約第 ${part} 分鐘｜` : "");

type LessonRow = { id: string; title: string; src: string; lk: string | null; lv: number | null; cid: string; ct: string; k: string | null; v: number | null };

/** 課程教材逐字稿的命中（最多 limit 支教材；同一支只列最早命中的那一分鐘）。 */
export async function transcriptHits(db: D1Database, q: string, limit = 12): Promise<Hit[]> {
  const terms = searchTerms(q);
  if (!terms.length || terms.join("").length < 2) return [];
  const where = terms.map(() => "text LIKE ? ESCAPE '\\'").join(" AND ");
  const binds = terms.map((t) => `%${likeEsc(t)}%`);
  const [batch, single] = await Promise.all([
    db.prepare(`SELECT src, part, text FROM media_tr_parts WHERE ${where} ORDER BY src, part LIMIT 200`).bind(...binds).all<{ src: string; part: number; text: string }>().then((r) => r.results).catch(() => []),
    db.prepare(`SELECT lesson_id, part, text FROM lesson_transcript_parts WHERE ${where} ORDER BY lesson_id, part LIMIT 200`).bind(...binds).all<{ lesson_id: string; part: number; text: string }>().then((r) => r.results).catch(() => []),
  ]);
  const bySrc = new Map<string, { part: number; text: string; n: number }>();
  for (const r of batch) {
    const cur = bySrc.get(r.src);
    if (cur) cur.n++;
    else bySrc.set(r.src, { part: r.part, text: r.text, n: 1 });
  }
  const byLesson = new Map<string, { part: number; text: string; n: number }>();
  for (const r of single) {
    const cur = byLesson.get(r.lesson_id);
    if (cur) cur.n++;
    else byLesson.set(r.lesson_id, { part: r.part, text: r.text, n: 1 });
  }
  const cols = `l.id, l.title, (l.media_type || ':' || l.media_ref) AS src, l.cover_key AS lk, l.art_version AS lv, c.id AS cid, c.title AS ct, COALESCE(c.cover_key, c.edm_key) AS k, c.art_version AS v`;
  const rows: LessonRow[] = [];
  const srcs = [...bySrc.keys()].slice(0, 80);
  for (let i = 0; i < srcs.length; i += 40) {
    const ch = srcs.slice(i, i + 40);
    rows.push(...(await db.prepare(`SELECT ${cols} FROM lessons l JOIN courses c ON c.id = l.course_id WHERE ${PUBLIC} AND (l.media_type || ':' || l.media_ref) IN (${ch.map(() => "?").join(",")})`).bind(...ch).all<LessonRow>()).results);
  }
  const ids = [...byLesson.keys()].slice(0, 80);
  for (let i = 0; i < ids.length; i += 40) {
    const ch = ids.slice(i, i + 40);
    rows.push(...(await db.prepare(`SELECT ${cols} FROM lessons l JOIN courses c ON c.id = l.course_id WHERE ${PUBLIC} AND l.id IN (${ch.map(() => "?").join(",")})`).bind(...ch).all<LessonRow>()).results);
  }
  const out = new Map<string, Hit>();
  for (const l of rows) {
    if (out.has(l.id)) continue;
    const m = byLesson.get(l.id) ?? bySrc.get(l.src);
    if (!m) continue;
    // 命中越多分鐘越前面（最多加到 0.5 分）
    out.set(l.id, { kind: "transcript", tag: "逐字稿", prio: 6, id: `transcript:${l.id}`, title: l.title, sub: `${minuteText(m.part)}${snippetOf(m.text, terms)}`, link: `/course/${l.cid}?lesson=${enc(l.id)}`, thumb: pub(l.lk, l.lv ?? 0) ?? pub(l.k, l.v ?? 0), score: 1 + Math.min(0.5, m.n * 0.05), courseId: l.cid });
  }
  return [...out.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Line儲存櫃搜尋用：哪些檔案的逐字稿裡有這些關鍵字（只找「已啟用」的逐字稿；回傳 檔案編號 → 命中的前後文）。
 * 只在給定的檔案主人範圍裡找；每個檔案看不看得到，由呼叫的地方照原本的權限過濾。
 */
export async function lockerTranscriptMatch(db: D1Database, owners: string[], terms: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!owners.length || !terms.length) return out;
  const where = terms.map(() => "(p.text LIKE ? ESCAPE '\\' OR p.raw LIKE ? ESCAPE '\\')").join(" AND ");
  const binds = terms.flatMap((t) => [`%${likeEsc(t)}%`, `%${likeEsc(t)}%`]);
  for (let i = 0; i < owners.length; i += 40) {
    const ch = owners.slice(i, i + 40);
    const { results } = await db
      .prepare(`SELECT p.item_id, p.part, p.text, p.raw FROM locker_transcript_parts p JOIN locker_transcripts t ON t.item_id = p.item_id WHERE t.enabled = 1 AND t.owner_sub IN (${ch.map(() => "?").join(",")}) AND ${where} ORDER BY p.item_id, p.part LIMIT 300`)
      .bind(...ch, ...binds)
      .all<{ item_id: string; part: number; text: string; raw: string }>()
      .catch(() => ({ results: [] as { item_id: string; part: number; text: string; raw: string }[] }));
    for (const r of results) {
      if (out.has(r.item_id)) continue;
      const low = terms.map((t) => t.toLowerCase());
      const body = low.every((t) => r.text.toLowerCase().includes(t)) ? r.text : r.raw;
      out.set(r.item_id, `逐字稿${r.part > 0 ? `（約第 ${r.part} 分鐘）` : ""}：${snippetOf(body, terms)}`);
    }
  }
  return out;
}

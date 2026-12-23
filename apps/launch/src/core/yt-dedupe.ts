/**
 * 重複影片（YouTube、乾淨世界）。
 * 杜杜龍 2026-12-23 改定：「下次遇到重複的，一樣上架，但是後台有一個管理頁面，讓我手動決定，是否要合併，要保留哪一邊」——
 * 清單同步不再略過重複的影片，照樣匯入；這裡負責把重複的找出來、記進 video_dups，由杜杜龍在「設定 › 重複影片」自己選。
 * 哪些算「同一支影片」：
 *  ① 影片編號一樣、放在不同課程（同一門課裡把一支影片切成好幾章不算）。
 *  ② 編號不同、內容相同（同一個檔案在 YouTube 上傳了兩次）：片長相差 1 秒內，而且 YouTube 自動截的三張畫面檔案完全一樣；
 *     或標題相同、三張畫面的檔案大小相差 1% 內（YouTube 重新壓縮過）。只有標題一樣、只有片長一樣都不算（例如每月表揚大會、每週對焦會）。
 *  ③ 有一支是乾淨世界的（沒有自動截圖可以比）：片長相差 1 秒內，而且標題相同——兩支都是乾淨世界要完全一樣；和 YouTube 比時，一個包含另一個就算（至少 6 個字），
 *     例如杜杜龍的「01-餐館服務員小王的故事」＝YouTube「營之有道 01 餐館服務員小王的故事」。
 * 2026-12-23 用全站 1,045 支影片驗證過：找到 8 組真的重複、沒有誤判。規則見 docs/rules/youtube-sync-import.md。
 */
import type { D1Database } from "../d1.ts";
import { gjIdOf, gjSql, isGjId } from "../contract/ganjing.ts";
import { loadGj } from "./ganjing.ts";
import { fetchYoutubeMeta } from "../youtube.ts";

/** 和站上重複的影片：where＝和它相同的那一支放在哪裡。 */
export type Dup = { id: string; title: string; where: string };
type Print = { id: string; seconds: number; title: string; stills: string };

export const videoIdIn = (url: string | null | undefined): string | null => gjIdOf(url) ?? /(?:[?&]v=|youtu\.be\/|\/(?:live|shorts|embed)\/)([A-Za-z0-9_-]{11})/.exec(url ?? "")?.[1] ?? null;
const titleKey = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** 標題相同：去掉標點、空白後一樣，或一個是另一個的開頭（至少 8 個字）。 */
export function sameTitle(a: string, b: string): boolean {
  const [x, y] = [titleKey(a), titleKey(b)].sort((p, q) => p.length - q.length) as [string, string];
  return !!x && (x === y || (x.length >= 8 && y.startsWith(x)));
}
const parts = (s: string) => s.split(",").map((x) => ({ size: Number(x.split(":")[0]), hash: x }));
/** 乾淨世界影片的標題比對（規則見檔頭 ③）；cross＝另一支是 YouTube。 */
export function sameGjTitle(a: string, b: string, cross: boolean): boolean {
  const [x, y] = [titleKey(a), titleKey(b)].sort((p, q) => p.length - q.length) as [string, string];
  return x.length >= 4 && (x === y || (cross && x.length >= 6 && y.includes(x)));
}
/** 兩支影片的三張截圖（「大小:指紋」用逗號分開）是不是同一支影片。 */
export function sameStills(a: string, b: string, titles: boolean): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [x, y] = [parts(a), parts(b)];
  return titles && x.length === y.length && x.every((p, i) => Math.abs(p.size - y[i]!.size) <= 0.01 * Math.max(p.size, y[i]!.size));
}

/** YouTube 自動截的三張畫面（片長 1/4、1/2、3/4）；還沒產生就回空字串，不記錄，下次再查。 */
async function readStills(id: string): Promise<string> {
  const got = await Promise.all(
    [1, 2, 3].map(async (n) => {
      const res = await fetch(`https://i.ytimg.com/vi/${id}/hq${n}.jpg`).catch(() => null);
      if (!res?.ok) return "";
      const b = await res.arrayBuffer();
      const h = new Uint8Array(await crypto.subtle.digest("SHA-1", b));
      return `${b.byteLength}:${[...h.slice(0, 8)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    }),
  );
  return got.every(Boolean) ? got.join(",") : "";
}

/** 全站用到 YouTube、乾淨世界影片的教材（影片來源與存成外部連結的都算）。 */
type Use = { lesson: string; course: string; courseTitle: string; ref: string };
async function siteUses(db: D1Database): Promise<Use[]> {
  const [a, b] = await Promise.all([
    db.prepare("SELECT l.id AS lesson, l.course_id AS course, c.title AS courseTitle, l.media_ref AS ref FROM lessons l JOIN courses c ON c.id = l.course_id WHERE (l.media_type = 'youtube' OR " + gjSql("l.") + ") AND l.media_ref IS NOT NULL ORDER BY l.course_id, l.position").all<Use>(),
    db.prepare("SELECT a.lesson_id AS lesson, a.course_id AS course, c.title AS courseTitle, a.link_url AS ref FROM lesson_attachments a JOIN courses c ON c.id = a.course_id WHERE a.kind = 'link' AND a.att_type IN ('youtube', 'ganjing') ORDER BY a.course_id, a.lesson_id").all<Use>(),
  ]);
  return [...a.results, ...b.results.map((x) => ({ ...x, ref: videoIdIn(x.ref) ?? "" })).filter((x) => x.ref)];
}

/** 補齊秒數與原始標題（YouTube 官方 API，50 支一次；查過就記住，之後不再查。沒有金鑰就只用記住的；乾淨世界的在 gj_videos）。 */
async function loadPrints(db: D1Database, key: string | undefined, all: string[]): Promise<Map<string, Print>> {
  const ids = all.filter((id) => !isGjId(id));
  const want = new Set(ids);
  const { results } = await db.prepare("SELECT video_id AS id, seconds, title, stills FROM yt_prints").all<Print>();
  const out = new Map(results.filter((r) => want.has(r.id)).map((r) => [r.id, r]));
  for (const v of (await loadGj(db, all, Infinity)).values()) out.set(v.id, { id: v.id, seconds: Math.round(v.seconds), title: v.title, stills: "" });
  const miss = key ? ids.filter((id) => !out.has(id)) : [];
  const chunks = Array.from({ length: Math.ceil(miss.length / 50) }, (_, i) => miss.slice(i * 50, i * 50 + 50));
  for (let i = 0; i < chunks.length; i += 5) {
    await Promise.all(
      chunks.slice(i, i + 5).map(async (chunk) => {
        const meta = await fetchYoutubeMeta(key!, chunk);
        if (!meta.size) return; // 整批都沒有：多半是連線失敗，不記錄，下次再查
        const rows = chunk.map((id): Print => ({ id, seconds: meta.get(id)?.seconds ?? 0, title: meta.get(id)?.title ?? "", stills: "" }));
        for (const r of rows) out.set(r.id, r);
        // 查得到但還沒有片長（處理中、直播還沒開始）：不記錄，下次再查
        const save = rows.filter((r) => r.seconds > 0 || !meta.has(r.id));
        if (save.length) await db.batch(save.map((r) => db.prepare("INSERT OR IGNORE INTO yt_prints (video_id, seconds, title) VALUES (?, ?, ?)").bind(r.id, r.seconds, r.title)));
      }),
    );
  }
  return out;
}

type Same = { a: string; b: string; why: "same" | "stills" | "title" };
/**
 * 這些影片裡哪幾對是同一支（編號不同的）。focus＝只看和這幾支有關的（清單預覽用）；budget＝這次最多向 YouTube 補讀幾支影片的畫面，
 * 標題一樣的先讀；left＝還有幾支沒讀到畫面（下次再比）。讀過的畫面記在 yt_prints，之後不再讀。
 */
async function findSame(db: D1Database, key: string | undefined, refs: string[], o: { focus?: Set<string>; first?: Set<string>; budget: number }): Promise<{ pairs: Same[]; left: number }> {
  const prints = await loadPrints(db, key, refs);
  const list = refs.map((id) => prints.get(id)).filter((p): p is Print => !!p && p.seconds > 0).sort((a, b) => a.seconds - b.seconds);
  const pairs: Same[] = [];
  const near: { x: Print; y: Print; alike: boolean }[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && list[j]!.seconds - list[i]!.seconds <= 1; j++) {
      const [x, y] = [list[i]!, list[j]!];
      if (o.focus && !o.focus.has(x.id) && !o.focus.has(y.id)) continue;
      const [gx, gy] = [isGjId(x.id), isGjId(y.id)];
      if (gx || gy) {
        if (sameGjTitle(x.title, y.title, gx !== gy)) pairs.push({ a: x.id, b: y.id, why: "title" });
      } else near.push({ x, y, alike: sameTitle(x.title, y.title) });
    }
  }
  // 補讀畫面：和這次新匯入有關的、標題一樣的排前面，其餘隨機（讀不到的影片才不會每次都卡在最前面）
  const want = new Map<string, number>();
  for (const n of near) {
    const w = (o.first?.has(n.x.id) || o.first?.has(n.y.id) ? 0 : 4) + (n.alike ? 0 : 2) + Math.random();
    for (const p of [n.x, n.y]) if (!p.stills) want.set(p.id, Math.min(want.get(p.id) ?? 99, w));
  }
  const todo = [...want].sort((a, b) => a[1] - b[1]).slice(0, o.budget).map(([id]) => id);
  const learned: [string, string][] = [];
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(
      todo.slice(i, i + 8).map(async (id) => {
        const s = await readStills(id);
        if (s) (prints.get(id)!.stills = s), learned.push([id, s]);
      }),
    );
  }
  for (let i = 0; i < learned.length; i += 100) await db.batch(learned.slice(i, i + 100).map(([id, v]) => db.prepare("UPDATE yt_prints SET stills = ? WHERE video_id = ?").bind(v, id)));
  for (const n of near) if (sameStills(n.x.stills, n.y.stills, n.alike)) pairs.push({ a: n.x.id, b: n.y.id, why: "stills" });
  return { pairs, left: want.size - learned.length };
}

/** 清單預覽用：這批影片裡，哪幾支和站上（或同一份清單裡）的重複。只查、不寫入。items 不含這門課已經有的。 */
export async function previewDups(db: D1Database, key: string | undefined, items: { id: string; title: string }[]): Promise<Dup[]> {
  if (!items.length) return [];
  const site = new Map<string, string>();
  for (const u of await siteUses(db)) if (!site.has(u.ref)) site.set(u.ref, u.courseTitle);
  const fresh = items.filter((it) => !site.has(it.id));
  const focus = new Set(fresh.map((it) => it.id));
  const { pairs } = fresh.length ? await findSame(db, key, [...new Set([...site.keys(), ...focus])], { focus, budget: 90 }) : { pairs: [] };
  return items.flatMap((it) => {
    const where = site.get(it.id);
    if (where !== undefined) return [{ id: it.id, title: it.title, where: `「${where}」` }];
    const other = pairs.flatMap((p) => (p.a === it.id ? [p.b] : p.b === it.id ? [p.a] : []));
    const on = other.find((id) => site.has(id));
    return other.length ? [{ id: it.id, title: it.title, where: on ? `「${site.get(on)}」` : "同一份清單裡的另一支" }] : [];
  });
}

/**
 * 全站找一次重複影片，新的記進 video_dups 等杜杜龍決定（排程每小時一次、清單同步有新影片時、後台按「重新檢查」）。
 * fresh＝剛匯入的教材編號：回傳的 fresh 數＝其中有幾筆和別的影片重複。
 * 一支影片在同一門課裡切成好幾章的，不列入（合併會弄壞章節）。
 */
export async function scanVideoDups(db: D1Database, key: string | undefined, o: { fresh?: string[]; budget?: number } = {}): Promise<{ added: number; fresh: number; left: number }> {
  const uses = await siteUses(db);
  const sides = new Map<string, Use[]>();
  for (const u of uses) sides.set(`${u.ref}|${u.course}`, [...(sides.get(`${u.ref}|${u.course}`) ?? []), u]);
  const byRef = new Map<string, string[]>();
  for (const list of sides.values()) if (list.length === 1) byRef.set(list[0]!.ref, [...(byRef.get(list[0]!.ref) ?? []), list[0]!.lesson]);
  const freshIds = new Set(o.fresh ?? []);
  const { pairs, left } = await findSame(db, key, [...byRef.keys()], { first: new Set(uses.filter((u) => freshIds.has(u.lesson)).map((u) => u.ref)), budget: o.budget ?? 40 });
  const found = new Map<string, { a: string; b: string; why: string }>();
  const put = (a: string, b: string, why: string) => found.set([a, b].sort().join("|"), { a: a < b ? a : b, b: a < b ? b : a, why });
  for (const ls of byRef.values()) for (let i = 1; i < ls.length; i++) put(ls[0]!, ls[i]!, "same");
  for (const p of pairs) put(byRef.get(p.a)![0]!, byRef.get(p.b)![0]!, p.why);
  const had = new Map((await db.prepare("SELECT id, status FROM video_dups").all<{ id: string; status: string }>()).results.map((r) => [r.id, r.status]));
  const add = [...found].filter(([id]) => !had.has(id));
  // 已經不成立的（教材刪了、影片換了）拿掉；還有畫面沒讀完時不動，免得誤刪
  const gone = left ? [] : [...had].filter(([id, st]) => st === "open" && !found.has(id)).map(([id]) => id);
  const stmts = [
    ...add.map(([id, p]) => db.prepare("INSERT OR IGNORE INTO video_dups (id, lesson_a, lesson_b, why) VALUES (?, ?, ?, ?)").bind(id, p.a, p.b, p.why)),
    ...gone.map((id) => db.prepare("DELETE FROM video_dups WHERE id = ? AND status = 'open'").bind(id)),
  ];
  for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
  return { added: add.length, fresh: new Set([...found.values()].flatMap((p) => [p.a, p.b]).filter((id) => freshIds.has(id))).size, left };
}

/** 杜杜龍已經決定不要的影片（合併時移除的那一邊）：這些課的清單同步不可以再把它匯入回來。 */
export async function droppedVideos(db: D1Database, courses: string[]): Promise<string[]> {
  const { results } = await db.prepare("SELECT drop_video AS v FROM video_dups WHERE status = 'merged' AND drop_video <> '' AND drop_course IN (SELECT value FROM json_each(?))").bind(JSON.stringify(courses)).all<{ v: string }>();
  return results.map((r) => r.v);
}

/** 寫在同步結果裡的說明（沒有重複就是空字串）。 */
export const dupNote = (n: number): string => (n ? `其中 ${n} 支和別的影片重複，已照樣上架；請到「設定 › 重複影片」決定要不要合併` : "");

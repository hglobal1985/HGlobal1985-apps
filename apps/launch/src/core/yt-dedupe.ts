/**
 * 清單同步（YouTube、乾淨世界）排除重複（杜杜龍 2026-12-23「清單同步時，要自動排除已重複的內容，相同影片只能匯入一次」）。
 * 兩種都算「相同影片」，全站只匯入一次：
 *  ① 影片編號一樣：這門課、別的課都算。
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

type Item = { id: string; title: string; date: string | null }; // imports.ts 的 PlItem（多的欄位原樣留著）
/** 略過的影片：where＝和它相同的那一支放在哪裡。 */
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

/** 全站教材已經用到的 YouTube、乾淨世界影片 → 放在哪一門課（影片來源與存成外部連結的都算）。 */
async function siteVideos(db: D1Database): Promise<Map<string, string>> {
  const [a, b] = await Promise.all([
    db.prepare("SELECT l.media_ref AS r, c.title AS c FROM lessons l JOIN courses c ON c.id = l.course_id WHERE (l.media_type = 'youtube' OR " + gjSql("l.") + ") AND l.media_ref IS NOT NULL").all<{ r: string; c: string }>(),
    db.prepare("SELECT a.link_url AS r, c.title AS c FROM lesson_attachments a JOIN courses c ON c.id = a.course_id WHERE a.kind = 'link' AND a.att_type IN ('youtube', 'ganjing')").all<{ r: string; c: string }>(),
  ]);
  const out = new Map<string, string>();
  for (const x of a.results) if (!out.has(x.r)) out.set(x.r, x.c);
  for (const x of b.results) {
    const id = videoIdIn(x.r);
    if (id && !out.has(id)) out.set(id, x.c);
  }
  return out;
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

/**
 * 把播放清單讀到的影片分成「真的新的」與「重複的」。items 不含這門課已經有的（readPlaylist 已略過）。
 * 清單裡同一支上傳兩次時，留最早上傳的那一支。wait＝標題、片長都一樣但 YouTube 還沒產生截圖，無法確定，留到下次同步再判斷。
 */
export async function splitDuplicates<T extends Item>(db: D1Database, key: string | undefined, items: T[]): Promise<{ fresh: T[]; dups: Dup[]; wait: number }> {
  if (!items.length) return { fresh: [], dups: [], wait: 0 };
  const site = await siteVideos(db);
  const dups: Dup[] = [];
  const rest = items.filter((it) => {
    const where = site.get(it.id);
    if (where !== undefined) dups.push({ id: it.id, title: it.title, where: `「${where}」` });
    return where === undefined;
  });
  if (!rest.length) return { fresh: [], dups, wait: 0 };
  const prints = await loadPrints(db, key, [...site.keys(), ...rest.map((r) => r.id)]);
  const bySec = new Map<number, string[]>();
  const add = (id: string) => {
    const s = prints.get(id)?.seconds ?? 0;
    if (s > 0) bySec.set(s, [...(bySec.get(s) ?? []), id]);
  };
  for (const id of site.keys()) add(id);
  const learned = new Map<string, string>();
  const stillsOf = async (id: string): Promise<string> => {
    const p = prints.get(id)!;
    if (isGjId(id)) return ""; // 乾淨世界沒有自動截圖
    if (!p.stills && (p.stills = await readStills(id))) learned.set(id, p.stills);
    return p.stills;
  };
  const drop = new Set<string>();
  let wait = 0;
  const inList = new Map(rest.map((r) => [r.id, r]));
  for (const it of [...rest].sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"))) {
    const s = prints.get(it.id)?.seconds ?? 0;
    // 片長相差 1 秒內的才比畫面，一次比 6 支
    const near = s > 0 ? [s, s - 1, s + 1].flatMap((x) => bySec.get(x) ?? []) : [];
    let hit = "";
    let unsure = false;
    const mine = near.length ? await stillsOf(it.id) : "";
    for (let i = 0; i < near.length && !hit; i += 6) {
      const group = near.slice(i, i + 6);
      const theirs = await Promise.all(group.map(stillsOf));
      group.forEach((id, k) => {
        if (isGjId(id) || isGjId(it.id)) {
          if (!hit && sameGjTitle(prints.get(id)!.title, prints.get(it.id)!.title, isGjId(id) !== isGjId(it.id))) hit = id;
          return;
        }
        const alike = sameTitle(prints.get(id)!.title, prints.get(it.id)!.title);
        if (!hit && sameStills(mine, theirs[k]!, alike)) hit = id;
        else if (alike && (!mine || !theirs[k])) unsure = true;
      });
    }
    if (hit) (drop.add(it.id), dups.push({ id: it.id, title: it.title, where: inList.has(hit) ? "同一份清單裡的另一支" : `「${site.get(hit)}」` }));
    else if (unsure) (drop.add(it.id), wait++);
    else add(it.id);
  }
  const save = [...learned];
  for (let i = 0; i < save.length; i += 100) await db.batch(save.slice(i, i + 100).map(([id, v]) => db.prepare("UPDATE yt_prints SET stills = ? WHERE video_id = ?").bind(v, id)));
  return { fresh: rest.filter((r) => !drop.has(r.id)), dups, wait };
}

/** 寫在同步結果裡的說明（沒有略過就是空字串）。 */
export function dupNote(dups: Dup[], wait: number): string {
  const lines = dups.slice(0, 5).map((d) => `・${d.title.slice(0, 40)}（和${d.where}相同）`);
  return [
    dups.length ? `略過 ${dups.length} 支重複的影片：\n${lines.join("\n")}${dups.length > 5 ? `\n…還有 ${dups.length - 5} 支` : ""}` : "",
    wait ? `${wait} 支可能重複，YouTube 還在處理畫面，下次同步再判斷` : "",
  ].filter(Boolean).join("\n");
}

/**
 * Line儲存櫃搜尋（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「搜尋」）：
 * 用檔名、網址、文字檔內容、日期找檔案。範圍二選一：own＝只搜目前這個儲存櫃（預設）；all＝全網站「這個人看得到的」儲存櫃。
 * 每位會員的範圍選擇存在 member_prefs.locker_scope（所有裝置同步）；訪客只在當下畫面記著。
 */
import { lockerTranscriptMatch } from "./transcript-search.ts";
import type { LockerSearch, LockerSearchHit, LockerSearchScope } from "../contract.ts";
import { fail, type Ctx } from "./base.ts";
import { canSeeRow, type Seer, reachableFolderIds, ITEM_COLS, accessMany, folderCounts, foldersOf, lockerRow, toFolder, toItem, type FolderRow, type ItemRow, type LockerRow } from "./locker.ts";

const HIT_MAX = 200;
const OWNER_CHUNK = 60;

const likeEsc = (s: string) => s.replace(/[\\%_]/g, (ch) => `\\${ch}`);
const pad = (n: string) => n.padStart(2, "0");
/** 搜尋字像日期就轉成比對台灣日期（YYYY-MM-DD）的樣式：2026-12-11、2026/12、12/11、12月11日 都可以。 */
export function lockerDateLike(term: string): string | null {
  let m = term.match(/^(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?)?月?$/);
  if (m) return `${m[1]}-${pad(m[2]!)}${m[3] ? `-${pad(m[3])}` : "-%"}`;
  m = term.match(/^(\d{1,2})[-/月](\d{1,2})日?$/);
  if (m) return `%-${pad(m[1]!)}-${pad(m[2]!)}`;
  return null;
}

export async function savedLockerScope(ctx: Ctx): Promise<LockerSearchScope> {
  if (!ctx.session) return "own";
  const r = await ctx.db.prepare("SELECT locker_scope AS s FROM member_prefs WHERE member_sub = ?").bind(ctx.session.sub).first<{ s: string }>().catch(() => null);
  return r?.s === "all" ? "all" : "own";
}
export async function saveLockerScope(ctx: Ctx, sub: string, scope: LockerSearchScope): Promise<void> {
  await ctx.db.prepare("INSERT INTO member_prefs (member_sub, locker_scope) VALUES (?1, ?2) ON CONFLICT(member_sub) DO UPDATE SET locker_scope = ?2").bind(sub, scope).run();
}

export async function searchLockers(ctx: Ctx, o: { q: string; owner: string; scope: LockerSearchScope | ""; linkToken: string }): Promise<LockerSearch> {
  const row = (await lockerRow(ctx.db, o.owner)) ?? fail(404, "not_found", "找不到這個儲存櫃");
  const scope: LockerSearchScope = o.scope || (await savedLockerScope(ctx));
  const terms = o.q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  // 先確認看得到哪些儲存櫃：目前這個一定要看得到；「全網站」再加上其他看得到的（不公開、要有連結的不會出現）。
  const rows: LockerRow[] = scope === "all" ? (await ctx.db.prepare("SELECT * FROM lockers").all<LockerRow>()).results : [row];
  const [here, others] = await Promise.all([accessMany(ctx, [row], o.linkToken), scope === "all" ? accessMany(ctx, rows.filter((r) => r.owner_sub !== row.owner_sub)) : Promise.resolve(new Map())]);
  if (!here.get(row.owner_sub)?.view) fail(403, "forbidden", here.get(row.owner_sub)?.reason || "沒有權限看這個儲存櫃");
  if (!terms.length) return { scope, items: [], folders: [], more: false };
  const nameOf = new Map(rows.map((r) => [r.owner_sub, r.owner_name]));
  // 每個儲存櫃只搜看的人看得到的權限（杜杜龍 2026-12-16 五種權限）。
  const tierOf = (ow: string): Seer => (ow === row.owner_sub ? here.get(ow) : others.get(ow)) ?? 0;
  const owners = [row.owner_sub, ...rows.filter((r) => r.owner_sub !== row.owner_sub && others.get(r.owner_sub)?.view).map((r) => r.owner_sub)];
  const where: string[] = [];
  const binds: string[] = [];
  for (const t of terms) {
    const like = `%${likeEsc(t)}%`;
    const date = lockerDateLike(t);
    where.push(`(name LIKE ? ESCAPE '\\' OR COALESCE(url, '') LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' OR ocr_text LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM file_text ft WHERE ft.item_id = locker_items.id AND ft.body LIKE ? ESCAPE '\\') OR EXISTS (SELECT 1 FROM locker_transcripts lt WHERE lt.item_id = locker_items.id AND lt.enabled = 1 AND lt.summary LIKE ? ESCAPE '\\') OR EXISTS (SELECT 1 FROM locker_transcript_parts lp JOIN locker_transcripts lt ON lt.item_id = lp.item_id WHERE lp.item_id = locker_items.id AND lt.enabled = 1 AND lp.text LIKE ? ESCAPE '\\')${date ? " OR substr(datetime(created_at, '+8 hours'), 1, 10) LIKE ? OR COALESCE(event_date, '') LIKE ?" : ""})`);
    binds.push(like, like, like, like, like, like, like, ...(date ? [date, date] : [])); // 第五個：文件內容（每一頁文字＋插圖讀出的字，杜杜龍 2026-12-19）；第六、七個：逐字稿摘要與內容（杜杜龍 2026-12-20 統一搜尋，和課程檔案下載同一套）
  }
  type Hit = ItemRow & { body: string };
  const chunks: string[][] = [];
  for (let i = 0; i < owners.length; i += OWNER_CHUNK) chunks.push(owners.slice(i, i + OWNER_CHUNK));
  const found = (
    await Promise.all(
      chunks.map((ch) =>
        ctx.db
          .prepare(`SELECT ${ITEM_COLS}, body FROM locker_items WHERE owner_sub IN (${ch.map(() => "?").join(",")}) AND ${where.join(" AND ")} ORDER BY created_at DESC, id LIMIT ${HIT_MAX + 1}`)
          .bind(...ch, ...binds)
          .all<Hit>(),
      ),
    )
  ).flatMap((r) => r.results);
  // 逐字稿裡有關鍵字的檔案也算命中（杜杜龍 2026-12-17「所有的逐字稿都要可被搜尋」；只找已啟用的逐字稿，權限照下面同一套過濾）。
  const trHit = await lockerTranscriptMatch(ctx.db, owners, terms);
  const extraIds = [...trHit.keys()].filter((id) => !found.some((f) => f.id === id)).slice(0, HIT_MAX);
  for (let i = 0; i < extraIds.length; i += 40) {
    const ch = extraIds.slice(i, i + 40);
    found.push(...(await ctx.db.prepare(`SELECT ${ITEM_COLS}, body FROM locker_items WHERE id IN (${ch.map(() => "?").join(",")})`).bind(...ch).all<Hit>()).results);
  }
  for (let i = found.length - 1; i >= 0; i--) if (!canSeeRow(tierOf(found[i]!.owner_sub), found[i]!)) found.splice(i, 1);
  found.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? -1 : 1));
  const top = found.slice(0, HIT_MAX);
  // 每個命中檔案所在的資料夾名稱；目前這個儲存櫃另外列出名稱符合的資料夾。
  const folderOwners = [...new Set([row.owner_sub, ...top.map((x) => x.owner_sub)])];
  const folderRows = new Map<string, FolderRow>();
  let hereFolders: FolderRow[] = [];
  await Promise.all(
    folderOwners.slice(0, 40).map(async (ow) => {
      const fs = await foldersOf(ctx.db, ow);
      if (ow === row.owner_sub) hereFolders = fs;
      for (const f of fs) folderRows.set(f.id, f);
    }),
  );
  const low = terms.map((t) => t.toLowerCase());
  const hereOk = reachableFolderIds(hereFolders, tierOf(row.owner_sub));
  const hitFolders = hereFolders.filter((f) => hereOk.has(f.id) && low.every((t) => f.name.toLowerCase().includes(t)));
  const counts = hitFolders.length ? await folderCounts(ctx.db, row.owner_sub, hereFolders, tierOf(row.owner_sub)) : new Map<string, number>();
  const snippet = (body: string): string | undefined => {
    if (!body) return undefined;
    const b = body.toLowerCase();
    const at = low.map((t) => b.indexOf(t)).filter((i) => i >= 0).sort((x, y) => x - y)[0];
    if (at === undefined) return undefined;
    const from = Math.max(0, at - 20);
    return `${from ? "…" : ""}${body.slice(from, at + 60).replace(/\s+/g, " ").trim()}${at + 60 < body.length ? "…" : ""}`;
  };
  const items: LockerSearchHit[] = await Promise.all(
    top.map(async (r) => {
      const s = snippet(r.body) ?? snippet(r.ocr_text ?? "") ?? trHit.get(r.id);
      return { ...(await toItem(ctx.env, r)), ownerName: nameOf.get(r.owner_sub) ?? row.owner_name, folderName: folderRows.get(r.folder_id)?.name ?? "", ...(s ? { snippet: s } : {}) };
    }),
  );
  return { scope, items, folders: hitFolders.map((f) => toFolder(f, counts)), more: found.length > HIT_MAX };
}

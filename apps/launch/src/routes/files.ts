/** 行動大學 API 路由：檔案總管（杜杜龍 2026-12-19 第一階段，規則見 docs/rules/file-manager.md）。單一檔案頁、留言、讚、逐字稿沿用 /locker/item… 那一套（routes/locker.ts）。 */
import type { Handler } from "../api-core.ts";
import { FILE_TYPES, FM_BATCH_MAX, FM_OWNER, FM_NO_BRAND, type FileHome, type FileItem, type FileList, type FileCoverStatus, type FileNoCover, type FileScan, type FileSort, type FileTrashRow, type FileType, type FileUploadStart } from "../contract/files.ts";
import { fail, readJson, type Ctx } from "../core/base.ts";
import { noCoverFiles, runScan, scanStatus } from "../core/files-scan.ts";
import { keywordChoices } from "../core/keywords.ts";
import { addFileLink, resolveTagKey, syncFileCats, allBrands, batchUpdateFiles, brandInfo, cleanBrandIds, fileHome, fileRow, finishFileUpload, levelFromBody, listFiles, listTrash, purgeTrash, putFilePart, requireFileManager, restoreFiles, restoreVersion, saveFileText, startFileUpload, toFileItems, toggleBrandSub, trashFiles, type UploadMeta } from "../core/files.ts";
import { requireMember, requireSuperAdmin, notify, notifyEach, adminSubs } from "../core/base.ts";
import { createFileTag, tagKindOf, tagName } from "../core/file-tags.ts";
import { createFolder, deleteFolder, folderChoices, folderRow, folderView, listFolders, moveFiles, updateFolder } from "../core/file-folders.ts";
import type { FileExpiring, FileFolder, FileOfExtra, FileLogRow, FileSimilarGroup, FileUsage } from "../contract/files.ts";
import { fileLogs, fileUsage, similarFiles } from "../core/file-stats.ts";

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const idsOf = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && /^[\w-]{1,40}$/.test(x)))].slice(0, FM_BATCH_MAX);
type UploadBody = { hash?: unknown; size?: unknown; uploadId?: unknown; name?: unknown; mime?: unknown; brands?: unknown; aud?: unknown; rule?: unknown; width?: unknown; height?: unknown; durationSec?: unknown; pages?: unknown; note?: unknown; source?: unknown; replace?: unknown; folder?: unknown };
async function metaOf(ctx: Ctx, b: UploadBody): Promise<UploadMeta> {
  // 放進資料夾：沒指定「誰看得到」就跟資料夾一樣。
  const folder = await folderRow(ctx.db, str(b.folder, 40));
  const lv = folder && b.aud === undefined ? { level: folder.level, rule: folder.level_rule, aud: folder.aud } : await levelFromBody(ctx, b.aud, b.rule);
  return { ...(folder ? { folder: folder.id } : {}), name: str(b.name, 200), mime: str(b.mime, 120).toLowerCase(), brands: await cleanBrandIds(ctx.db, b.brands), ...lv, width: num(b.width), height: num(b.height), durationSec: num(b.durationSec), pages: num(b.pages), note: str(b.note, 500), source: str(b.source, 200), ...(str(b.replace, 40) ? { replace: str(b.replace, 40) } : {}) };
}

/** 檔案下載裡這個檔案分到哪些品牌（附件卡片與教材檔案的「品牌」那一行共用）。 */
async function brandsOfItem(ctx: Ctx, itemId: string | null): Promise<FileOfExtra> {
  if (!itemId) return { itemId: null, brands: [], brandIds: [] };
  const [{ results }, brands] = await Promise.all([ctx.db.prepare("SELECT brand_id FROM file_brands WHERE item_id = ? AND brand_id != ''").bind(itemId).all<{ brand_id: string }>(), allBrands(ctx.db)]);
  const names = new Map(brands.map((b) => [b.id, b.name]));
  const ids = results.map((r) => r.brand_id).filter((x) => names.has(x));
  return { itemId, brands: ids.map((x) => names.get(x) ?? ""), brandIds: ids };
}

export const filesRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/files\/tag\/([^/]{1,40})(?:\/([^/]{1,40}))?$/,
    // 標籤網址（杜杜龍 2026-12-21）：/tag/編號（永久）、/tag/短網址、/tag/短網址/編號（以編號為準）→ 是哪個品牌／分類。訪客也可以查。
    async (ctx, [a, b]): Promise<{ id: string }> => ({ id: (await resolveTagKey(ctx.db, [a!, b ?? ""])) ?? fail(404, "not_found", "找不到這個標籤，可能已經刪除") }),
  ],
  [
    "GET",
    /^\/files\/of-extra\/([\w-]{1,40})$/,
    // 課程編輯的附件卡片顯示「品牌」（杜杜龍 2026-12-19「附件卡片加品牌那行」）：這個附件對應檔案下載的哪個檔案、分到哪些品牌。
    async (ctx, [id]): Promise<FileOfExtra> => {
      await requireFileManager(ctx);
      // 先看「哪裡在用」的對應；盤點之後才上傳的附件沒有對應，改用「同檔名、同大小」找（只找到一個才算）。
      const use =
        (await ctx.db.prepare("SELECT u.item_id FROM file_uses u JOIN locker_items i ON i.id = u.item_id WHERE u.ref_id = ? AND u.kind IN ('extra', 'xlink') LIMIT 1").bind(id!).first<{ item_id: string }>()) ??
        (await ctx.db
          .prepare("SELECT MIN(i.id) AS item_id FROM lesson_extras e JOIN locker_items i ON i.owner_sub = ? AND i.kind != 'link' AND i.name = e.name AND i.bytes = e.size WHERE e.id = ? AND e.kind = 'file' HAVING COUNT(*) = 1")
          .bind(FM_OWNER, id!)
          .first<{ item_id: string }>());
      return brandsOfItem(ctx, use?.item_id ?? null);
    },
  ],
  [
    "GET",
    /^\/files\/of-attachment\/([\w-]{1,40})$/,
    // 教材本身的檔案（編輯教材面板的「檔案」分欄）顯示「品牌」（杜杜龍 2026-12-20「在編輯教材檔案的視窗裡找不到品牌分類」）：和附件卡片同一套。
    async (ctx, [id]): Promise<FileOfExtra> => {
      await requireFileManager(ctx);
      const use =
        (await ctx.db.prepare("SELECT u.item_id FROM file_uses u JOIN locker_items i ON i.id = u.item_id WHERE u.ref_id = ? AND u.kind = 'attachment' LIMIT 1").bind(id!).first<{ item_id: string }>()) ??
        (await ctx.db
          .prepare("SELECT MIN(i.id) AS item_id FROM lesson_attachments a JOIN locker_items i ON i.owner_sub = ? AND i.kind != 'link' AND i.name = a.name AND i.bytes = a.size WHERE a.id = ? AND a.kind = 'file' HAVING COUNT(*) = 1")
          .bind(FM_OWNER, id!)
          .first<{ item_id: string }>());
      return brandsOfItem(ctx, use?.item_id ?? null);
    },
  ],
  [
    "GET",
    /^\/files\/course-tags\/([\w-]{1,40})$/,
    // 課程教材列檔名下方的小標籤（杜杜龍 2026-12-21）：這門課每一堂（教材檔案＋附件）貼了哪些標籤，一次回整門課，{ 教材編號: [{id,name}] }。
    async (ctx, [cid]) => {
      const sql = `SELECT x.lesson_id AS lid, b.brand_id AS bid FROM (
          SELECT a.lesson_id, COALESCE((SELECT u.item_id FROM file_uses u WHERE u.ref_id = a.id AND u.kind = 'attachment' LIMIT 1),
            (SELECT MIN(i.id) FROM locker_items i WHERE i.owner_sub = ?1 AND i.kind != 'link' AND i.name = a.name AND i.bytes = a.size)) AS item_id
          FROM lesson_attachments a WHERE a.course_id = ?2
          UNION ALL
          SELECT e.lesson_id, COALESCE((SELECT u.item_id FROM file_uses u WHERE u.ref_id = e.id AND u.kind IN ('extra', 'xlink') LIMIT 1),
            (SELECT MIN(i.id) FROM locker_items i WHERE i.owner_sub = ?1 AND i.kind != 'link' AND e.kind = 'file' AND i.name = e.name AND i.bytes = e.size)) AS item_id
          FROM lesson_extras e WHERE e.course_id = ?2
        ) x JOIN file_brands b ON b.item_id = x.item_id AND b.brand_id != ''`;
      const [{ results }, brands] = await Promise.all([ctx.db.prepare(sql).bind(FM_OWNER, cid!).all<{ lid: string; bid: string }>(), allBrands(ctx.db)]);
      const names = new Map(brands.map((b) => [b.id, b.name]));
      const out: Record<string, { id: string; name: string }[]> = {};
      for (const r of results) {
        const name = names.get(r.bid);
        if (!name) continue;
        const list = (out[r.lid] ??= []);
        if (!list.some((t) => t.id === r.bid)) list.push({ id: r.bid, name });
      }
      return out;
    },
  ],
  ["GET", /^\/files\/home$/, async (ctx): Promise<FileHome> => (await syncFileCats(ctx.db, await keywordChoices(ctx, "category", null)).catch(() => undefined), { ...(await fileHome(ctx)), folders: await listFolders(ctx, "") })],
  [
    "GET",
    /^\/files\/list$/,
    // 檔案清單：brand＝品牌編號（none＝未分類；不給＝全部）、type＝分類、q＝搜尋、sort＝排序、cursor＝下一頁。只回這個人看得到的。
    async (ctx): Promise<FileList> => {
      const p = ctx.url.searchParams;
      const brandRaw = str(p.get("brand"), 40);
      const brand = brandRaw === FM_NO_BRAND ? "" : brandRaw || null;
      const type = (FILE_TYPES as readonly string[]).includes(p.get("type") ?? "") ? (p.get("type") as FileType) : null;
      const sort = (["new", "old", "name", "big", "hot"] as const).includes(p.get("sort") as FileSort) ? (p.get("sort") as FileSort) : "new";
      const folderId = str(p.get("folder"), 40);
      const q = str(p.get("q"), 60);
      const srcRaw = p.get("src");
      const src = srcRaw === "course" || srcRaw === "channel" ? srcRaw : null;
      const { rows, next, access } = await listFiles(ctx, { folder: folderId || null, brand, type, q, sort, cursor: p.get("cursor"), src });
      // 搜尋：標出「檔名沒有這個詞、是內容符合」的檔案（畫面會寫「內容符合」）。管理員另外把備註與來源也算成看得到的字。
      const ql = q.toLowerCase();
      const noteOf = new Map<string, string>();
      if (ql && access.edit && rows.length) {
        for (let i = 0; i < rows.length; i += 80) {
          const ch = rows.slice(i, i + 80).map((r) => r.id);
          for (const r of (await ctx.db.prepare(`SELECT item_id, note || ' ' || source AS t FROM file_meta WHERE item_id IN (${ch.map(() => "?").join(", ")})`).bind(...ch).all<{ item_id: string; t: string }>()).results) noteOf.set(r.item_id, r.t.toLowerCase());
        }
      }
      const mark = (items: FileItem[]): FileItem[] => (ql ? items.map((it) => (it.name.toLowerCase().includes(ql) || (noteOf.get(it.id) ?? "").includes(ql) ? it : { ...it, inText: true })) : items);
      if (folderId) {
        // 資料夾頁：看不到這個資料夾（或上面某一層）＝找不到。
        const view = await folderView(ctx, folderId, access);
        if (!view) return fail(404, "not_found", "找不到這個資料夾，或你沒有權限看");
        return { items: mark(await toFileItems(ctx, rows, access.edit)), next, can: { manage: access.edit }, ...(p.get("cursor") ? {} : { folder: view }) };
      }
      // 未分類只給管理員整理用。
      if (brand === "" && !access.edit) return { items: [], next: null, can: { manage: false }, brand: null };
      return { items: mark(await toFileItems(ctx, rows, access.edit)), next, can: { manage: access.edit }, ...(brand && !p.get("cursor") ? { brand: await brandInfo(ctx, brand, access) } : {}) };
    },
  ],
  [
    "POST",
    /^\/files\/upload\/start$/,
    // 開始上傳：先用內容指紋比對，已經有的就不用再傳（見 core/files.ts 的 startFileUpload）。
    async (ctx): Promise<FileUploadStart> => {
      const s = await requireFileManager(ctx);
      const b = await readJson<UploadBody>(ctx.req);
      return startFileUpload(ctx, s, str(b.hash, 64).toLowerCase(), num(b.size), await metaOf(ctx, b));
    },
  ],
  [
    "PUT",
    /^\/files\/upload\/part$/,
    async (ctx) => {
      const s = await requireFileManager(ctx);
      return putFilePart(ctx, s, str(ctx.url.searchParams.get("u"), 40), Number(ctx.url.searchParams.get("n")), await ctx.req.arrayBuffer());
    },
  ],
  [
    "POST",
    /^\/files\/upload\/complete$/,
    async (ctx) => {
      const s = await requireFileManager(ctx);
      const b = await readJson<UploadBody>(ctx.req);
      const r = await finishFileUpload(ctx, s, str(b.uploadId, 40), await metaOf(ctx, b));
      await queueDocCover(ctx);
      return r;
    },
  ],
  [
    "POST",
    /^\/files\/links$/,
    // 新增連結（YouTube、網頁）。
    async (ctx) => {
      const s = await requireFileManager(ctx);
      const b = await readJson<{ url?: unknown; name?: unknown; brands?: unknown; aud?: unknown; rule?: unknown; folder?: unknown }>(ctx.req);
      const folder = await folderRow(ctx.db, str(b.folder, 40));
      const lv = folder && b.aud === undefined ? { level: folder.level, rule: folder.level_rule, aud: folder.aud } : await levelFromBody(ctx, b.aud, b.rule);
      const id: string = await addFileLink(ctx, s, str(b.url, 2000), str(b.name, 200), { brands: await cleanBrandIds(ctx.db, b.brands), ...lv, ...(folder ? { folder: folder.id } : {}) }).catch((e: Error & { code?: string }) => fail(e.code === "bad_url" ? 400 : e.code === "duplicate" ? 409 : 500, e.code ?? "error", e.message));
      await ctx.env.JOBS?.send({ type: "link-type" }, { delaySeconds: 3 }).catch(() => undefined);
      return { id };
    },
  ],
  [
    "POST",
    /^\/files\/batch$/,
    // 多選批次：加上／拿掉品牌、改誰看得到。
    async (ctx) => {
      const s = await requireFileManager(ctx);
      const b = await readJson<{ ids?: unknown; addBrands?: unknown; removeBrands?: unknown; aud?: unknown; rule?: unknown; folder?: unknown }>(ctx.req);
      // folder＝搬進這個資料夾（空字串＝移出資料夾）；權限不變。
      if (typeof b.folder === "string") return { ok: true, count: await moveFiles(ctx.db, idsOf(b.ids), str(b.folder, 40), s) };
      return { ok: true, count: await batchUpdateFiles(ctx, idsOf(b.ids), b) };
    },
  ],
  [
    "POST",
    /^\/files\/trash$/,
    // 丟進回收桶（30 天內可還原）。
    async (ctx) => {
      const s = await requireFileManager(ctx);
      const b = await readJson<{ ids?: unknown }>(ctx.req);
      return { ok: true, count: await trashFiles(ctx.db, idsOf(b.ids), { sub: s.sub, name: s.name }) };
    },
  ],
  // ---------- 資料夾（第三批，core/file-folders.ts） ----------
  ["GET", /^\/files\/folders$/, async (ctx): Promise<{ folders: FileFolder[] }> => ({ folders: await listFolders(ctx, str(ctx.url.searchParams.get("parent"), 40)) })],
  // 管理員搬檔案時挑資料夾：全部資料夾與完整路徑。
  ["GET", /^\/files\/folders\/all$/, async (ctx) => (await requireFileManager(ctx), { folders: await folderChoices(ctx.db) })],
  ["POST", /^\/files\/folders$/, async (ctx) => createFolder(ctx, await requireFileManager(ctx), await readJson(ctx.req))],
  // 改名、搬移、改誰看得到（改權限＝套用到裡面含子資料夾的全部檔案）。
  ["PUT", /^\/files\/folders\/([\w-]{1,40})$/, async (ctx, [id]) => (await requireFileManager(ctx), updateFolder(ctx, id!, await readJson(ctx.req)))],
  // 刪除資料夾：不刪檔案，裡面的東西移到上一層。
  ["DELETE", /^\/files\/folders\/([\w-]{1,40})$/, async (ctx, [id]) => deleteFolder(ctx.db, id!, await requireFileManager(ctx))],
  ["GET", /^\/files\/admin\/trash$/, async (ctx): Promise<{ rows: FileTrashRow[] }> => (await requireFileManager(ctx), { rows: await listTrash(ctx) })],
  [
    "POST",
    /^\/files\/admin\/trash\/restore$/,
    async (ctx) => {
      const s = await requireFileManager(ctx);
      return { ok: true, count: await restoreFiles(ctx.db, idsOf((await readJson<{ ids?: unknown }>(ctx.req)).ids), s) };
    },
  ],
  [
    "POST",
    /^\/files\/admin\/trash\/purge$/,
    // 永久刪除（救不回來；畫面用 confirmDanger 要打 ok）。
    async (ctx) => {
      const s = await requireFileManager(ctx);
      return { ok: true, count: await purgeTrash(ctx.env, ctx.db, idsOf((await readJson<{ ids?: unknown }>(ctx.req)).ids), s, FM_OWNER) };
    },
  ],
  [
    "POST",
    /^\/files\/items\/([\w-]{1,40})\/versions\/([\w-]{1,40})\/restore$/,
    // 回復成某一個舊版。
    async (ctx, [id, vid]) => {
      const s = await requireFileManager(ctx);
      const it = (await fileRow(ctx.db, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      await restoreVersion(ctx.env, ctx.db, it, vid!, { sub: s.sub, name: s.name });
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/files\/items\/([\w-]{1,40})\/text$/,
    // 第七批：存文件內文（上傳時瀏覽器讀出來的，給搜尋用）。
    async (ctx, [id]) => {
      await requireFileManager(ctx);
      const it = (await fileRow(ctx.db, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      return { ok: true, chars: await saveFileText(ctx.db, it.id, (await readJson<{ text?: unknown }>(ctx.req)).text) };
    },
  ],
  [
    "POST",
    /^\/files\/brands\/([\w-]{1,40})\/subscribe$/,
    // 訂閱／取消訂閱品牌（登入會員；按了就生效）。
    async (ctx, [id]) => toggleBrandSub(ctx, requireMember(ctx), id!),
  ],
  // ---------- 第五批：操作紀錄、快到期與已到期（core/file-stats.ts） ----------
  [
    "GET",
    /^\/files\/admin\/log$/,
    // 操作紀錄（新到舊）：item＝只看某一個檔案；before＝上一頁最後一筆的編號。
    async (ctx): Promise<{ rows: FileLogRow[]; next: number | null }> => {
      await requireFileManager(ctx);
      const p = ctx.url.searchParams;
      return fileLogs(ctx.db, { itemId: str(p.get("item"), 60) || undefined, before: Number(p.get("before")) || undefined });
    },
  ],
  // 第六批：用量統計、疑似重複（只提醒，不自動處理）。
  ["GET", /^\/files\/admin\/usage$/, async (ctx): Promise<FileUsage> => (await requireFileManager(ctx), fileUsage(ctx.db))],
  ["GET", /^\/files\/admin\/similar$/, async (ctx): Promise<{ groups: FileSimilarGroup[] }> => (await requireFileManager(ctx), { groups: await similarFiles(ctx.db) })],
  ["GET", /^\/files\/admin\/no-cover$/, async (ctx): Promise<{ rows: FileNoCover[] }> => (await requireFileManager(ctx), { rows: await noCoverFiles(ctx.env, ctx.db) })],
  // 背景封面（core/doc-cover.ts）：狀態；按「現在就做」＝這次請求裡做一小批（約 25 秒，畫面會一直叫到做完）；retry＝失敗的再試一次。
  ["GET", /^\/files\/admin\/covers$/, async (ctx): Promise<FileCoverStatus> => (await requireFileManager(ctx), { ...(await import("../core/doc-cover.ts").then((m) => m.coverStatus(ctx.db))), links: await import("../core/link-type.ts").then((m) => m.pendingLinkCount(ctx.db)) })],
  [
    "POST",
    /^\/files\/admin\/covers$/,
    async (ctx): Promise<FileCoverStatus & { made: number; err: number }> => {
      await requireFileManager(ctx);
      const b = await readJson<{ retry?: unknown }>(ctx.req).catch(() => ({ retry: false }));
      const m = await import("../core/doc-cover.ts");
      if (b.retry === true) await m.retryFailedCovers(ctx.db);
      const lt = await import("../core/link-type.ts");
      const l = await lt.classifyLinks(ctx.env, { limit: 3, budgetMs: 12_000 });
      const r = await m.renderDocCovers(ctx.env, { limit: 3, budgetMs: 15_000 });
      return { ...(await m.coverStatus(ctx.db)), links: await lt.pendingLinkCount(ctx.db), made: r.done + l.done, err: r.failed + l.failed };
    },
  ],
  ["GET", /^\/files\/admin\/scan$/, async (ctx): Promise<FileScan> => (await requireFileManager(ctx), scanStatus(ctx.db))],
  [
    "POST",
    /^\/files\/admin\/scan$/,
    // 舊檔盤點做一批（畫面會一直叫到做完）。
    async (ctx): Promise<FileScan> => {
      const s = await requireFileManager(ctx);
      const b = await readJson<{ retry?: unknown }>(ctx.req).catch(() => ({ retry: false }));
      return runScan(ctx.env, ctx.db, { sub: s.sub, name: s.name }, { retry: b.retry === true });
    },
  ],
  // ---------- 貼標籤面板直接新增標籤／申請（杜杜龍 2026-12-21） ----------
  [
    "POST",
    /^\/file-tags$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ kind?: unknown; name?: unknown }>(ctx.req);
      return createFileTag(ctx, s.sub, tagKindOf(b.kind), tagName(b.name));
    },
  ],
  [
    "POST",
    /^\/file-tag-requests$/,
    async (ctx) => {
      const s = await requireFileManager(ctx);
      const b = await readJson<{ kind?: unknown; name?: unknown; source?: unknown; item?: unknown }>(ctx.req);
      const kind = tagKindOf(b.kind);
      const name = tagName(b.name);
      if (!name) return fail(400, "name_required", "請輸入標籤名稱");
      const item = str(b.item, 40);
      const source = (item ? (await ctx.db.prepare("SELECT name FROM locker_items WHERE id = ?").bind(item).first<{ name: string }>())?.name : "") || str(b.source, 200);
      const dup = await ctx.db.prepare("SELECT id FROM tag_requests WHERE status = 'pending' AND kind = ? AND name = ?").bind(kind, name).first<{ id: string }>();
      if (dup) return { id: dup.id, already: true };
      const id = crypto.randomUUID();
      const kindText = kind === "cat" ? "分類" : "品牌";
      const supers = await adminSubs(ctx.db);
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO tag_requests (id, kind, name, source, by_sub, by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, kind, name, source, s.sub, s.name, Date.now()),
        ...notifyEach(ctx.db, supers.filter((x) => x !== s.sub), "system", `標籤申請：${kindText}「${name}」`, `${s.name || "管理員"} 申請新增${kindText}標籤「${name}」${source ? `（教材來源：${source}）` : ""}，請到「標籤申請」審核。`, "/admin/tag-requests"),
      ]);
      return { id };
    },
  ],
  [
    "GET",
    /^\/admin\/tag-requests$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT id, kind, name, source, by_name AS byName, status, created_at AS createdAt FROM tag_requests ORDER BY status = 'pending' DESC, created_at DESC LIMIT 200").all();
      return results;
    },
  ],
  [
    "POST",
    /^\/admin\/tag-requests\/([\w-]+)$/,
    async (ctx, [rid]) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ approve?: unknown; name?: unknown }>(ctx.req);
      const r = await ctx.db.prepare("SELECT id, kind, name, by_sub, status FROM tag_requests WHERE id = ?").bind(rid).first<{ id: string; kind: string; name: string; by_sub: string; status: string }>();
      if (!r) return fail(404, "not_found", "找不到這個申請");
      if (r.status !== "pending") return fail(409, "decided", "這個申請已經審核過了");
      const kind = tagKindOf(r.kind);
      const kindText = kind === "cat" ? "分類" : "品牌";
      const approve = b.approve === true;
      const name = tagName(b.name) || r.name;
      const tag = approve ? await createFileTag(ctx, s.sub, kind, name) : null;
      await ctx.db.batch([
        ctx.db.prepare("UPDATE tag_requests SET status = ?, tag_id = ?, name = ?, decided_at = ?, decided_by = ? WHERE id = ?").bind(approve ? "approved" : "rejected", tag?.id ?? null, name, Date.now(), s.sub, r.id),
        notify(ctx.db, { sub: r.by_sub }, "apply", approve ? `標籤申請通過：${kindText}「${name}」` : `標籤申請未通過：${kindText}「${r.name}」`, approve ? `你申請的${kindText}標籤「${name}」已新增，現在可以在貼標籤面板選它。` : `你申請的${kindText}標籤「${r.name}」沒有通過。`, "/files"),
      ]);
      return { ok: true, tag };
    },
  ],
  [
    "GET",
    /^\/admin\/unused-files$/,
    async (ctx) => {
      // 設定 › 沒人在用的圖與檔案 › 檔案（超級管理員；杜杜龍 2026-12-21）。
      requireSuperAdmin(ctx);
      const { unusedFiles } = await import("../core/file-orphans.ts");
      return unusedFiles(ctx.db);
    },
  ],
  [
    "DELETE",
    /^\/admin\/unused-files$/,
    async (ctx) => {
      // 永久刪除：?hash=＝一份沒人在用的實體檔案；?legacy=＝一個以前存兩份留下的舊檔；?legacy=all＝全部舊檔。刪之前伺服器會再數一次有沒有人在用。
      requireSuperAdmin(ctx);
      const { dropLegacy, dropUnusedBlob } = await import("../core/file-orphans.ts");
      const hash = ctx.url.searchParams.get("hash") ?? "";
      const legacy = ctx.url.searchParams.get("legacy") ?? "";
      if (hash) {
        if (!(await dropUnusedBlob(ctx.env, ctx.db, hash))) fail(409, "conflict", "這個檔案現在有地方在用，沒有刪除");
        return { ok: true, deleted: 1 };
      }
      if (legacy) return { ok: true, deleted: await dropLegacy(ctx.env, ctx.db, legacy === "all" ? undefined : legacy) };
      return fail(400, "invalid_request", "請指定要刪的檔案");
    },
  ],
];

/** 上傳完成：丟進背景佇列做封面（佇列由正式版處理；沒有佇列的環境就等每 10 分鐘的排程）。 */
async function queueDocCover(ctx: Ctx): Promise<void> {
  await ctx.env.JOBS?.send({ type: "doc-cover" }, { delaySeconds: 5 }).catch(() => undefined);
  await ctx.env.JOBS?.send({ type: "doc-text" }, { delaySeconds: 20 }).catch(() => undefined); // 每一頁文字＋插圖讀字（杜杜龍 2026-12-19）
}

/** 行動大學 API 路由：封面輪播與相簿（中心、系列、課程共用 cover_media；杜杜龍 2026-12-04 從 routes/media.ts 拆出，在 mediaRoutes 裡原位展開，順序不變）。 */
import { albumNodes, cleanSlug, lastSeg, parentOf } from "../core/album-paths.ts";
import { foldersOf, folderSlugOf, lockerRootPath } from "../core/locker.ts";
import type { AlbumResolved } from "../contract.ts";
import { currentRankCode } from "../rank-codes.ts";
import { scenePending } from "../scene-vision.ts";
import { photoOcrPending } from "../photo-ocr.ts";
import { loadJob, recompressStatus, runRecompress, saveJob } from "../recompress.ts";
import { renameForType, shrinkImage } from "../image-store.ts";
import { type CoverMediaKind, type CoverScope, type AlbumInfo, type AlbumSubfolders, type AlbumPermissions } from "../contract.ts";
import { centerKey } from "../central.ts";
import { ocrEdmImage, ocrPending } from "../edm-vision.ts";
import { loadConfig } from "../ui-config.ts";
import { imageSize } from "../image-size.ts";
import { sniffImage } from "../media.ts";
import { type CoverRow, ALBUM_READONLY_TEXT, FOLDER_NAME_MAX, CUSTOM_ALBUM_NAME_MAX, CUSTOM_ALBUM_PREFIX, customAlbumIdOfKey, customParentOf, requireCustomAlbumEdit, addCoverRow, mayDeleteCover, personItems, scheduleItems, albumPermMap, albumRefOf, albumsIndex, audit, coverItem, takenAtSql, coverItems, coverKindOf, coverMediaInfo, coverRoom, dim, fail, fillImageDims, imageInfoByKey, isBlockKey, pubUrl, putInFolder, ranks, readJson, reconcileCenterEdm, requireCoverOwner, requireCoverRowOwner, requireFolderManage, requireMember, requireSuperAdmin, subfoldersOf } from "../api-core.ts";
import type { Handler } from "../api-core.ts";

/** 相簿第一層的網址名稱不能用這些（以後可能有別的用途）。 */
const RESERVED_ALBUM_TOP = new Set(["search", "new", "edit", "admin", "api"]);
export const mediaAlbumRoutes: [string, RegExp, Handler][] = [
  // ---------- 封面輪播與相簿（杜杜龍 2026-11-21）：中心、系列、課程共用 cover_media ----------
  [
    "GET",
    /^\/cover-media$/,
    async (ctx) => {
      // 公開：封面輪播與中心「相簿」讀同一份資料。?kind=center|series|course&key=中心名稱|系列名稱|課程編號
      const kind = coverKindOf(ctx.url.searchParams.get("kind"));
      const key = (ctx.url.searchParams.get("key") ?? "").trim().slice(0, 100);
      if (!key) return [];
      // 區塊照片（杜杜龍 2026-11-24）：沒有權限的人也看得到全部預覽縮圖，畫面蓋鎖頭遮罩（LockMask）與原因，所以這裡不再擋清單。
      const lookup = kind === "center" ? centerKey(key) : key;
      if (kind === "center") await reconcileCenterEdm(ctx.db, lookup).catch(() => undefined); // 課程 EDM 自動併入中心 EDM 空間
      await fillImageDims(ctx.env, ctx.db, kind, lookup);
      // 還沒辨識的中心 EDM 圖（舊的、課程併入的）每次讀取在背景補辨識幾張，慢慢補齊。
      if (kind === "center" && ctx.defer) ctx.defer(ocrPending(ctx.env, ctx.db, 2).catch(() => undefined));
      return coverItems(ctx.db, kind, lookup);
    },
  ],
  [
    "GET",
    /^\/albums$/,
    async (ctx) => albumsIndex(ctx),
  ],
  [
    "GET",
    /^\/admin\/albums\/permissions$/,
    async (ctx) => {
      // 相簿「誰可以上傳」總覽（杜杜龍 2026-11-25，只有超級管理員）：各大類別與各資料夾目前的最低獎銜設定。
      requireSuperAdmin(ctx);
      const [all, perms, rk] = await Promise.all([albumsIndex(ctx), albumPermMap(ctx.db), ranks(ctx.db)]);
      const idx = { ...all, groups: all.groups.filter((g) => g.id !== "person" && g.id !== "schedule") }; // 人物封面照不能在相簿上傳，沒有上傳權限可設定
      return {
        ranks: [...rk.values()].filter((r) => r.code !== "none").map((r) => ({ code: r.code, name: r.name })),
        groups: [...idx.groups.map((g) => ({ id: g.id, label: g.label, uploadMinRank: perms.get(`group:${g.id}`) ?? "" })), { id: "recipe", label: "食譜（直接發佈、審核投稿、管理分類）", uploadMinRank: perms.get("group:recipe") ?? "" }],
        folders: idx.groups.flatMap((g) => g.folders.map((f) => ({ id: f.id, title: f.title, groupId: g.id, count: f.count, uploadMinRank: perms.get(f.id) ?? null }))),
      } satisfies AlbumPermissions;
    },
  ],
  [
    "PUT",
    /^\/admin\/albums\/permission$/,
    async (ctx) => {
      // 設定某個大類別（group:…）或某個資料夾的最低上傳獎銜；uploadMinRank＝""：只有原本的管理權限；null：資料夾沿用類別設定。
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ key?: unknown; uploadMinRank?: unknown }>(ctx.req);
      const key = typeof b.key === "string" ? b.key.slice(0, 200) : "";
      if (!/^(group:(edm|cover|series|course|block|treasure|recipe)|(center|series|course|block):.{1,160})$/.test(key)) return fail(400, "invalid_key", "相簿代碼不正確");
      if (b.uploadMinRank === null && !key.startsWith("group:")) {
        await ctx.db.prepare("DELETE FROM album_permissions WHERE key = ?").bind(key).run();
      } else {
        const code = typeof b.uploadMinRank === "string" ? currentRankCode(b.uploadMinRank) : "";
        if (code && !(await ranks(ctx.db)).has(code)) return fail(400, "invalid_rank", "獎銜不正確");
        await ctx.db.prepare("INSERT INTO album_permissions (key, upload_min_rank, updated_by, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT(key) DO UPDATE SET upload_min_rank = ?2, updated_by = ?3, updated_at = datetime('now')").bind(key, code, s.sub).run();
      }
      await audit(ctx.db, s.sub, "album.permission", "album", key, String(b.uploadMinRank)).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/admin\/albums\/info$/,
    async (ctx) => {
      // 相簿資訊總覽（杜杜龍 2026-11-25，只有超級管理員）：R2 佔用、上傳者姓名數量與排名、最近一次上傳、檔案大小排序、瀏覽數排序，以及上傳權限。
      requireSuperAdmin(ctx);
      const id = (ctx.url.searchParams.get("id") ?? "").slice(0, 200);
      const f = (await albumsIndex(ctx)).groups.flatMap((g) => g.folders).find((x) => x.id === id);
      if (!f) return fail(404, "not_found", "找不到這個相簿");
      const where = f.kind === "center" ? "owner_kind = 'center' AND center_key = ? AND scope = ?" : f.kind === "series" ? "owner_kind = 'series' AND owner_key = ?" : "owner_kind = 'course' AND owner_key = ?";
      const args = f.kind === "center" ? [id.split(":").slice(1, -1).join(":"), f.scope ?? "edm"] : [f.key];
      const [tot, up, big, hot, perms] = await Promise.all([
        ctx.db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes, MAX(created_at) AS last FROM cover_media WHERE ${where}`).bind(...args).first<{ n: number; bytes: number; last: string | null }>(),
        ctx.db.prepare(`SELECT COALESCE(NULLIF((SELECT name FROM member_profiles WHERE sub = cm.created_by), ''), NULLIF(MAX(cm.uploader_name), ''), '（不明）') AS name, COUNT(*) AS n, COALESCE(SUM(cm.bytes), 0) AS bytes FROM cover_media cm WHERE ${where} GROUP BY cm.created_by ORDER BY n DESC, bytes DESC LIMIT 30`).bind(...args).all<{ name: string; n: number; bytes: number }>(),
        ctx.db.prepare(`SELECT id, r2_key, bytes FROM cover_media WHERE ${where} AND kind = 'image' ORDER BY bytes DESC LIMIT 10`).bind(...args).all<{ id: string; r2_key: string; bytes: number }>(),
        ctx.db.prepare(`SELECT id, r2_key, views FROM cover_media WHERE ${where} AND kind = 'image' ORDER BY views DESC, created_at DESC LIMIT 10`).bind(...args).all<{ id: string; r2_key: string; views: number }>(),
        albumPermMap(ctx.db),
      ]);
      const own = perms.get(id) ?? null;
      const groupRank = perms.get(`group:${f.groupId}`) ?? "";
      return {
        id,
        title: f.title,
        count: tot?.n ?? 0,
        bytes: tot?.bytes ?? 0,
        lastUploadAt: tot?.last ?? null,
        uploaders: up.results.map((r) => ({ name: r.name, count: r.n, bytes: r.bytes })),
        bySize: big.results.map((r) => ({ id: r.id, url: pubUrl(r.r2_key, 0), bytes: r.bytes })),
        byViews: hot.results.map((r) => ({ id: r.id, url: pubUrl(r.r2_key, 0), views: r.views })),
        uploadMinRank: own,
        effectiveRank: own ?? groupRank,
        groupId: f.groupId,
        groupRank,
      } satisfies AlbumInfo;
    },
  ],
  [
    "POST",
    /^\/cover-media\/([\w-]{1,40})\/view$/,
    async (ctx, [id]) => {
      // 相簿照片瀏覽數 +1（看圖畫面看過一次；同一次開啟網站同一張只送一次，由前端控制）。
      await ctx.db.prepare("UPDATE cover_media SET views = views + 1 WHERE id = ? AND kind = 'image'").bind(id).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/albums\/subfolders$/,
    async (ctx) => {
      // 區塊相簿的子資料夾（杜杜龍 2026-11-26）：?key＝區塊相簿的照片鍵。
      const key = (ctx.url.searchParams.get("key") ?? "").slice(0, 60);
      if (!key || !(await isBlockKey(ctx.db, key))) return { folders: [], uncat: { count: 0, thumbs: [] }, canManage: false } satisfies AlbumSubfolders;
      return subfoldersOf(ctx, key);
    },
  ],
  [
    "POST",
    /^\/admin\/album-folders$/,
    async (ctx) => {
      const b = await readJson<{ key?: unknown; name?: unknown }>(ctx.req);
      const key = typeof b.key === "string" ? b.key.slice(0, 60) : "";
      const name = typeof b.name === "string" ? b.name.trim() : "";
      if (!key || !(await isBlockKey(ctx.db, key))) return fail(400, "invalid_key", "只有區塊相簿可以建立資料夾");
      const s = await requireFolderManage(ctx, key);
      if (!name) return fail(400, "name_required", "請輸入資料夾名稱");
      if (name.length > FOLDER_NAME_MAX || name === "未分類") return fail(400, "invalid_name", `名稱最多 ${FOLDER_NAME_MAX} 字，且不能叫「未分類」`);
      if (await ctx.db.prepare("SELECT 1 AS ok FROM album_folders WHERE owner_key = ? AND name = ?").bind(key, name).first()) return fail(409, "name_taken", "這個區塊已經有同名的資料夾");
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      await ctx.db.prepare("INSERT INTO album_folders (id, owner_key, name, created_by) VALUES (?, ?, ?, ?)").bind(id, key, name, s.sub).run();
      return { id, ...(await subfoldersOf(ctx, key)) };
    },
  ],
  [
    "PUT",
    /^\/admin\/album-folders\/([\w-]{1,40})$/,
    async (ctx, [id]) => {
      const row = await ctx.db.prepare("SELECT owner_key FROM album_folders WHERE id = ?").bind(id).first<{ owner_key: string }>();
      if (!row) return fail(404, "not_found", "找不到這個資料夾");
      await requireFolderManage(ctx, row.owner_key);
      const b = await readJson<{ name?: unknown }>(ctx.req);
      const name = typeof b.name === "string" ? b.name.trim() : "";
      if (!name) return fail(400, "name_required", "請輸入資料夾名稱");
      if (name.length > FOLDER_NAME_MAX || name === "未分類") return fail(400, "invalid_name", `名稱最多 ${FOLDER_NAME_MAX} 字，且不能叫「未分類」`);
      if (await ctx.db.prepare("SELECT 1 AS ok FROM album_folders WHERE owner_key = ? AND name = ? AND id <> ?").bind(row.owner_key, name, id).first()) return fail(409, "name_taken", "這個區塊已經有同名的資料夾");
      await ctx.db.prepare("UPDATE album_folders SET name = ? WHERE id = ?").bind(name, id).run();
      return subfoldersOf(ctx, row.owner_key);
    },
  ],
  [
    "DELETE",
    /^\/admin\/album-folders\/([\w-]{1,40})$/,
    async (ctx, [id]) => {
      // 刪除資料夾：裡面的照片回到「未分類」，不刪照片。
      const row = await ctx.db.prepare("SELECT owner_key FROM album_folders WHERE id = ?").bind(id).first<{ owner_key: string }>();
      if (!row) return fail(404, "not_found", "找不到這個資料夾");
      await requireFolderManage(ctx, row.owner_key);
      await ctx.db.batch([ctx.db.prepare("UPDATE cover_media SET folder_id = '' WHERE folder_id = ? AND owner_key = ?").bind(id, row.owner_key), ctx.db.prepare("DELETE FROM album_folders WHERE id = ?").bind(id)]);
      return subfoldersOf(ctx, row.owner_key);
    },
  ],
  [
    "POST",
    /^\/admin\/album-folders\/move$/,
    async (ctx) => {
      // 把照片移到資料夾（folderId＝null 或 ""：移回未分類）。
      const b = await readJson<{ key?: unknown; ids?: unknown; folderId?: unknown }>(ctx.req);
      const key = typeof b.key === "string" ? b.key.slice(0, 60) : "";
      const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
      const fid = typeof b.folderId === "string" ? b.folderId : "";
      if (!key || !ids.length || !(await isBlockKey(ctx.db, key))) return fail(400, "invalid_key", "請選擇要移動的照片");
      await requireFolderManage(ctx, key);
      if (fid && !(await ctx.db.prepare("SELECT 1 AS ok FROM album_folders WHERE id = ? AND owner_key = ?").bind(fid, key).first())) return fail(404, "not_found", "找不到這個資料夾");
      await ctx.db.batch(ids.map((id) => ctx.db.prepare("UPDATE cover_media SET folder_id = ? WHERE id = ? AND owner_kind = 'course' AND owner_key = ?").bind(fid, id, key)));
      return subfoldersOf(ctx, key);
    },
  ],
  // ---------- 自建相簿（杜杜龍 2026-12-09「新增相簿」）：超級管理員在相簿任何一層新增（可多層）；中心底下的相簿另外開放給該中心能管理相片的人 ----------
  [
    "POST",
    /^\/admin\/custom-albums$/,
    async (ctx) => {
      // parent＝目前所在的畫面：''＝相簿首頁、group:類別代碼、或資料夾 id（含 album:編號）。
      const s = requireMember(ctx);
      if (s) fail(403, "album_readonly", ALBUM_READONLY_TEXT); // 相簿改唯讀（杜杜龍 2026-12-20）：不能再新增相簿
      const b = await readJson<{ parent?: unknown; name?: unknown }>(ctx.req);
      const ref = typeof b.parent === "string" ? b.parent.slice(0, 200) : "";
      const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
      if (!name) return fail(400, "name_required", "請輸入相簿名稱");
      if (name.length > CUSTOM_ALBUM_NAME_MAX) return fail(400, "invalid_name", `相簿名稱最多 ${CUSTOM_ALBUM_NAME_MAX} 字`);
      const idx = await albumsIndex(ctx);
      const customs = idx.customs ?? [];
      const here =
        ref === "" ? !!idx.canAddAlbum : ref.startsWith("group:") ? !!idx.canAddAlbum && ref !== "group:recipe" && idx.order.includes(ref.slice(6)) : !![...idx.groups.flatMap((g) => g.folders), ...customs].find((f) => f.id === ref)?.canAddAlbum;
      if (!here) return fail(403, "forbidden", "沒有權限在這裡新增相簿");
      let depth = 0;
      for (let p = ref; p.startsWith("album:") && depth <= 10; depth++) p = customs.find((c) => c.id === p)?.parent ?? "";
      if (depth >= 10) return fail(400, "too_deep", "相簿最多 10 層");
      const { parent, centerKey: ck } = await customParentOf(ctx.db, ref);
      if (await ctx.db.prepare("SELECT 1 AS ok FROM custom_albums WHERE parent = ? AND COALESCE(center_key, '') = ? AND name = ?").bind(parent, ck ?? "", name).first()) return fail(409, "name_taken", "這裡已經有同名的相簿");
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO custom_albums (id, parent, name, center_key, created_by) VALUES (?, ?, ?, ?, ?)").bind(id, parent, name, ck, s.sub),
        audit(ctx.db, s.sub, "custom_album.create", "album", id, `${ref} ${name}`),
      ]);
      return { id: `album:${id}`, key: `${CUSTOM_ALBUM_PREFIX}${id}` };
    },
  ],
  [
    "PUT",
    /^\/admin\/custom-albums\/([\w-]{1,40})$/,
    async (ctx, [id]) => {
      const { s, row } = await requireCustomAlbumEdit(ctx, id!);
      const b = await readJson<{ name?: unknown }>(ctx.req);
      const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
      if (!name) return fail(400, "name_required", "請輸入相簿名稱");
      if (name.length > CUSTOM_ALBUM_NAME_MAX) return fail(400, "invalid_name", `相簿名稱最多 ${CUSTOM_ALBUM_NAME_MAX} 字`);
      if (await ctx.db.prepare("SELECT 1 AS ok FROM custom_albums WHERE parent = ? AND COALESCE(center_key, '') = ? AND name = ? AND id <> ?").bind(row.parent, row.center_key ?? "", name, id).first()) return fail(409, "name_taken", "這裡已經有同名的相簿");
      await ctx.db.batch([ctx.db.prepare("UPDATE custom_albums SET name = ? WHERE id = ?").bind(name, id), audit(ctx.db, s.sub, "custom_album.rename", "album", id!, name)]);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/custom-albums\/([\w-]{1,40})$/,
    async (ctx, [id]) => {
      // 只能刪空的相簿（裡面沒有照片、也沒有下一層相簿），避免一次刪掉救不回來的照片。
      const { s } = await requireCustomAlbumEdit(ctx, id!);
      const [photo, child] = await Promise.all([
        ctx.db.prepare("SELECT 1 AS ok FROM cover_media WHERE owner_kind = 'course' AND owner_key = ? LIMIT 1").bind(`${CUSTOM_ALBUM_PREFIX}${id}`).first(),
        ctx.db.prepare("SELECT 1 AS ok FROM custom_albums WHERE parent = ? LIMIT 1").bind(`album:${id}`).first(),
      ]);
      if (photo || child) return fail(409, "not_empty", "相簿裡還有照片或下一層相簿，請先刪除裡面的內容");
      await ctx.db.batch([ctx.db.prepare("DELETE FROM custom_albums WHERE id = ?").bind(id), audit(ctx.db, s.sub, "custom_album.delete", "album", id!, "")]);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/albums\/resolve$/,
    async (ctx): Promise<AlbumResolved> => {
      // 用網址路徑（/album/ 後面的部分）找到相簿裡的位置：類別、資料夾、自建相簿，或某位會員的 Line儲存櫃（含裡面的資料夾）。
      // 取「符合的最長一段」，後面多出來的段落只有儲存櫃會用（當成裡面的資料夾）。找不到回 none，畫面停在相簿首頁。
      const segs = (ctx.url.searchParams.get("path") ?? "").split("/").map((x) => x.normalize("NFKC").trim()).filter(Boolean).slice(0, 14);
      if (!segs.length) return { kind: "home", group: null, folderId: null };
      const nodes = albumNodes(await albumsIndex(ctx));
      const byPath = new Map(nodes.map((n) => [n.path.toLowerCase(), n]));
      const lockerFolder = async (owner: string, rest: string[]): Promise<string> => {
        const folders = await foldersOf(ctx.db, owner);
        let cur = "";
        for (const seg of rest) {
          const hit = folders.find((f) => f.parent_id === cur && folderSlugOf(f).toLowerCase() === seg.toLowerCase());
          if (!hit) break;
          cur = hit.id;
        }
        return cur;
      };
      for (let n = segs.length; n >= 1; n--) {
        const hit = byPath.get(segs.slice(0, n).join("/").toLowerCase());
        if (!hit) continue;
        if (hit.kind === "group") return { kind: "group", group: hit.group, folderId: null };
        if (hit.kind === "locker") return { kind: "locker", group: hit.group, folderId: hit.id, owner: hit.folder!.key, lockerFolderId: await lockerFolder(hit.folder!.key, segs.slice(n)), listed: true };
        return { kind: "folder", group: hit.group, folderId: hit.id };
      }
      // 沒列在總覽裡的儲存櫃（不公開、要有連結的）：網址還是找得到是誰的，能不能看由 /locker/view 判斷。
      const root = await lockerRootPath(ctx.db);
      const rootSegs = root ? root.split("/") : [];
      if (root && segs.length > rootSegs.length && segs.slice(0, rootSegs.length).join("/").toLowerCase() === root.toLowerCase()) {
        const row = await ctx.db.prepare("SELECT owner_sub FROM lockers WHERE slug = ? COLLATE NOCASE").bind(segs[rootSegs.length]!).first<{ owner_sub: string }>();
        if (row) return { kind: "locker", group: null, folderId: `locker:${row.owner_sub}`, owner: row.owner_sub, lockerFolderId: await lockerFolder(row.owner_sub, segs.slice(rootSegs.length + 1)), listed: false };
      }
      return { kind: "none", group: null, folderId: null };
    },
  ],
  [
    "PUT",
    /^\/admin\/albums\/slug$/,
    async (ctx) => {
      // 自訂某一層的網址名稱（超級管理員）：target＝group:類別代碼，或資料夾／自建相簿的編號。空白＝改回預設。同一層不能撞名。
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ target?: unknown; slug?: unknown }>(ctx.req);
      const target = typeof b.target === "string" ? b.target.slice(0, 200) : "";
      const raw = typeof b.slug === "string" ? b.slug.trim().slice(0, 80) : "";
      const slug = cleanSlug(raw);
      if (raw && !slug) return fail(400, "invalid_slug", "網址名稱只能用中文、英文、數字與連字號（-）");
      const nodes = albumNodes(await albumsIndex(ctx));
      const me = nodes.find((n) => n.id === target);
      if (!me) return fail(404, "not_found", "找不到這個相簿或類別");
      if (me.kind === "locker") return fail(400, "invalid_request", "會員儲存櫃的網址名稱請在儲存櫃的設定裡改");
      if (!slug) {
        await ctx.db.prepare("DELETE FROM album_slugs WHERE target = ?").bind(target).run();
        return { ok: true };
      }
      const up = parentOf(me.path);
      if (nodes.some((n) => n.id !== target && parentOf(n.path) === up && lastSeg(n.path).toLowerCase() === slug.toLowerCase())) return fail(409, "duplicate", "同一層已經有別的資料夾用這個網址名稱");
      if (!up && RESERVED_ALBUM_TOP.has(slug.toLowerCase())) return fail(400, "slug_reserved", `「${slug}」是保留的名稱，請換一個`);
      await ctx.db
        .prepare("INSERT INTO album_slugs (target, slug, updated_by) VALUES (?1, ?2, ?3) ON CONFLICT(target) DO UPDATE SET slug = ?2, updated_by = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
        .bind(target, slug, s.sub)
        .run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/albums\/folder$/,
    async (ctx) => {
      // 相簿專區的一個資料夾（杜杜龍 2026-11-25）：沒有權限的人禁止進入（鎖定的課程、區塊相簿回 403 與原因）。
      const id = (ctx.url.searchParams.get("id") ?? "").slice(0, 200);
      const idx = await albumsIndex(ctx);
      const f = [...idx.groups.flatMap((g) => g.folders), ...(idx.customs ?? [])].find((x) => x.id === id);
      if (!f) return fail(404, "not_found", "找不到這個相簿");
      if (f.locked) return fail(403, "locked", f.lockReason || "沒有權限進入這個相簿");
      if (f.kind === "person") return { folder: f, items: await personItems(ctx.db, f.key) };
      if (f.kind === "schedule") return { folder: f, items: await scheduleItems(ctx.db, f.key) };
      if (f.kind === "locker") return { folder: f, items: [] }; // Line儲存櫃：內容（照片、影片、連結、檔案）由 /locker/view 讀
      const kind: CoverMediaKind = f.kind === "block" || f.kind === "album" ? "course" : f.kind; // 自建相簿的照片＝course 類、owner_key alb:編號
      const lookup = f.kind === "center" ? centerKey(f.key) : f.key;
      return { folder: f, items: await coverItems(ctx.db, kind, lookup, f.scope) };
    },
  ],
  [
    "GET",
    /^\/albums\/search$/,
    async (ctx) => {
      // 搜尋「全部相簿」（杜杜龍 2026-11-25）：比對照片的場景標籤、照片文字（OCR）、EDM 活動日期；沒有權限（鎖定）的相簿不列。
      const tokens = (ctx.url.searchParams.get("q") ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4);
      if (!tokens.length || tokens.join("").length < 2) return { items: [] };
      const like = (t: string) => `%${t.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      const { results: byText } = await ctx.db
        .prepare(`SELECT cm.id, cm.scope, cm.kind, cm.r2_key, cm.poster_key, cm.width, cm.height, cm.duration_sec, cm.scene_text, cm.ocr_text, cm.event_date, cm.created_at, ${takenAtSql("cm")}, COALESCE(NULLIF(mp.name, ''), cm.uploader_name) AS uploader_name, COALESCE(NULLIF(mp.avatar, ''), cm.uploader_avatar) AS uploader_avatar, cm.owner_kind, cm.center_key, cm.owner_key FROM cover_media cm LEFT JOIN member_profiles mp ON mp.sub = cm.created_by WHERE cm.kind = 'image' AND ${tokens.map(() => "lower(cm.scene_text || ' ' || cm.ocr_text || ' ' || COALESCE(cm.event_date, '')) LIKE ? ESCAPE '\\'").join(" AND ")} ORDER BY cm.created_at DESC LIMIT 400`)
        .bind(...tokens.map(like))
        .all<{ id: string; scope: CoverScope; kind: "image"; r2_key: string; poster_key: string | null; width: number; height: number; duration_sec: number; scene_text: string; ocr_text: string; event_date: string | null; uploader_name: string | null; uploader_avatar: string | null; owner_kind: string; center_key: string | null; owner_key: string }>();
      // 語意比對（杜杜龍 2026-11-26）：搜「下午茶」也找得到寫「午茶交流會」的 EDM；只加入還沒被文字比對找到的照片，沒登入或 AI 沒回應就略過。
      const semIds = ctx.session ? await (await import("../semantic-search.ts")).semanticMediaIds(ctx.env, ctx.db, ctx.url.searchParams.get("q") ?? "").catch(() => [] as string[]) : [];
      const haveIds = new Set(byText.map((r) => r.id));
      const moreIds = semIds.filter((id) => !haveIds.has(id)).slice(0, 100);
      const byMeaning = moreIds.length
        ? (await ctx.db.prepare(`SELECT cm.id, cm.scope, cm.kind, cm.r2_key, cm.poster_key, cm.width, cm.height, cm.duration_sec, cm.scene_text, cm.ocr_text, cm.event_date, cm.created_at, ${takenAtSql("cm")}, COALESCE(NULLIF(mp.name, ''), cm.uploader_name) AS uploader_name, COALESCE(NULLIF(mp.avatar, ''), cm.uploader_avatar) AS uploader_avatar, cm.owner_kind, cm.center_key, cm.owner_key FROM cover_media cm LEFT JOIN member_profiles mp ON mp.sub = cm.created_by WHERE cm.kind = 'image' AND cm.id IN (${moreIds.map(() => "?").join(",")})`).bind(...moreIds).all<{ id: string; scope: CoverScope; kind: "image"; r2_key: string; poster_key: string | null; width: number; height: number; duration_sec: number; scene_text: string; ocr_text: string; event_date: string | null; uploader_name: string | null; uploader_avatar: string | null; owner_kind: string; center_key: string | null; owner_key: string }>()).results
        : [];
      const results = [...byText, ...byMeaning];
      const idx = await albumsIndex(ctx);
      const folders = new Map([...idx.groups.flatMap((g) => g.folders), ...(idx.customs ?? [])].map((f) => [f.id, f]));
      const items = [];
      for (const r of results) {
        const aid = r.owner_kind === "course" ? customAlbumIdOfKey(r.owner_key) : null; // 自建相簿的照片
        const fid = aid ? `album:${aid}` : r.owner_kind === "center" ? `center:${r.center_key}:${r.scope === "edm" ? "edm" : "cover"}` : r.owner_kind === "series" ? `series:${r.owner_key}` : folders.has(`course:${r.owner_key}`) ? `course:${r.owner_key}` : `block:${r.owner_key}`;
        const f = folders.get(fid);
        if (!f || f.locked) continue;
        items.push({ ...coverItem(r), folderId: f.id, folderTitle: f.title });
      }
      return { items: items.slice(0, 300) };
    },
  ],
  [
    "GET",
    /^\/albums\/recent$/,
    async (ctx) => {
      // 相簿首頁「最新上架」（杜杜龍 2026-12-20）：全站最新的照片（不含自建相簿、食譜），沒有權限（鎖定）的相簿不列。
      const { results } = await ctx.db
        .prepare(`SELECT cm.id, cm.scope, cm.kind, cm.r2_key, cm.poster_key, cm.width, cm.height, cm.duration_sec, cm.scene_text, cm.ocr_text, cm.event_date, cm.created_at, ${takenAtSql("cm")}, COALESCE(NULLIF(mp.name, ''), cm.uploader_name) AS uploader_name, COALESCE(NULLIF(mp.avatar, ''), cm.uploader_avatar) AS uploader_avatar, cm.owner_kind, cm.center_key, cm.owner_key FROM cover_media cm LEFT JOIN member_profiles mp ON mp.sub = cm.created_by WHERE cm.kind = 'image' AND cm.owner_key NOT LIKE 'alb:%' AND cm.owner_key NOT LIKE 'rcp:%' ORDER BY cm.created_at DESC LIMIT 80`)
        .all<{ id: string; scope: CoverScope; kind: "image"; r2_key: string; poster_key: string | null; width: number; height: number; duration_sec: number; scene_text: string; ocr_text: string; event_date: string | null; uploader_name: string | null; uploader_avatar: string | null; owner_kind: string; center_key: string | null; owner_key: string }>();
      const idx = await albumsIndex(ctx);
      const folders = new Map(idx.groups.flatMap((g) => g.folders).map((f) => [f.id, f]));
      const items = [];
      for (const r of results) {
        const fid = r.owner_kind === "center" ? `center:${r.center_key}:${r.scope === "edm" ? "edm" : "cover"}` : r.owner_kind === "series" ? `series:${r.owner_key}` : folders.has(`course:${r.owner_key}`) ? `course:${r.owner_key}` : `block:${r.owner_key}`;
        const f = folders.get(fid);
        if (!f || f.locked) continue;
        items.push({ ...coverItem(r), folderId: f.id, folderTitle: f.title });
        if (items.length >= 24) break;
      }
      return { items };
    },
  ],
  [
    "GET",
    /^\/albums\/semantic$/,
    async (ctx) => {
      // 相簿「此頁」搜尋的語意比對（杜杜龍 2026-11-26）：回意思相近的照片編號，畫面只在自己已打開的相簿裡挑出這些照片（權限照相簿本身）。
      if (!ctx.session) return { ids: [] };
      const { semanticMediaIds } = await import("../semantic-search.ts");
      return { ids: await semanticMediaIds(ctx.env, ctx.db, ctx.url.searchParams.get("q") ?? "").catch(() => [] as string[]) };
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-media$/,
    async (ctx) => {
      // 上傳一張照片（內文是圖片檔；瀏覽器已先壓縮，伺服器再照設定壓縮一次）。?kind&key&w&h
      const o = await requireCoverOwner(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 8 * 1024 * 1024) fail(413, "invalid_size", "圖片大小需在 8MB 以內（上傳時會自動壓縮）");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      await coverRoom(ctx.db, o);
      // 相簿照片獨立的存檔格式與畫質（杜杜龍 2026-11-25；先只套用成交百寶箱，確認沒問題才全站）。
      const app = (await loadConfig(ctx.db)).app;
      const ref = await albumRefOf(ctx.db, o.kind, o.lookup, o.scope);
      const albumOn = app.albumScope === "all" || (app.albumScope === "treasure" && ref.groupId === "treasure");
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "center", false, albumOn ? { format: app.albumFormat, quality: app.albumQuality } : undefined);
      const key = `album/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${renameForType("x.jpg", shrunk.type).split(".").pop()}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const id = await addCoverRow(ctx.db, o, { kind: "image", r2Key: key, posterKey: null, width: dim(ctx.url.searchParams.get("w")), height: dim(ctx.url.searchParams.get("h")), durationSec: 0, bytes: shrunk.data.byteLength, by: o.s.sub });
      await putInFolder(ctx, o, id); // 區塊相簿：上傳預設進目前所在的子資料夾（?folder=）
      // 中心 EDM：上傳後在背景用視覺模型辨識文字與活動日期（搜尋與依日期排序用）；失敗不影響上傳。
      if (o.kind === "center" && o.scope === "edm" && ctx.defer) ctx.defer(ocrEdmImage(ctx.env, ctx.db, id).catch(() => undefined));
      if (o.kind === "course" && ctx.defer) ctx.defer(Promise.all([scenePending(ctx.env, ctx.db, 2), photoOcrPending(ctx.env, ctx.db, 2)]).catch(() => undefined)); // 區塊照片：上傳後背景辨識場景（杜杜龍 2026-11-24）
      return { id, items: await coverItems(ctx.db, o.kind, o.lookup) };
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-media\/video$/,
    async (ctx) => {
      // 上傳一支短片（在上傳者的瀏覽器內已依「設定 › 儲存空間管理 › 封面輪播與短片」壓縮）。?kind&key&w&h&dur
      const o = await requireCoverOwner(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "檔案儲存空間尚未啟用");
      const cfg = (await loadConfig(ctx.db)).app;
      const dur = Math.round(Number(ctx.url.searchParams.get("dur")) || 0);
      if (dur > cfg.videoMaxSec + 2) fail(413, "video_too_long", `影片太長，上限 ${cfg.videoMaxSec} 秒`);
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength) fail(400, "invalid_video", "沒有收到影片");
      if (data.byteLength > cfg.videoMaxMb * 1024 * 1024) fail(413, "video_too_large", `影片壓縮後仍超過 ${cfg.videoMaxMb}MB，請剪短或降低畫質後再試`);
      const isMp4 = data.byteLength > 12 && String.fromCharCode(data[4]!, data[5]!, data[6]!, data[7]!) === "ftyp";
      const isWebm = data.byteLength > 4 && data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3;
      if (!isMp4 && !isWebm) fail(400, "invalid_video", "請上傳 MP4 或 WebM 影片");
      await coverRoom(ctx.db, o);
      const key = `album/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${isMp4 ? "mp4" : "webm"}`;
      await bucket.put(key, data.buffer as ArrayBuffer, { httpMetadata: { contentType: isMp4 ? "video/mp4" : "video/webm" } });
      const id = await addCoverRow(ctx.db, o, { kind: "video", r2Key: key, posterKey: null, width: dim(ctx.url.searchParams.get("w")), height: dim(ctx.url.searchParams.get("h")), durationSec: Math.min(dur, 600), bytes: data.byteLength, by: o.s.sub });
      return { id, items: await coverItems(ctx.db, o.kind, o.lookup) };
    },
  ],
  [
    "GET",
    /^\/admin\/recompress\/status$/,
    async (ctx) => {
      // 舊照片重新壓縮的進度（杜杜龍 2026-11-25，只有超級管理員）。
      requireSuperAdmin(ctx);
      return recompressStatus(ctx.db);
    },
  ],
  [
    "POST",
    /^\/admin\/recompress\/(start|stop)$/,
    async (ctx, [action]) => {
      // 開始／暫停全站舊照片重新壓縮。⚠ 覆蓋原檔、不可復原；排程每 10 分鐘分批處理，按「開始」後也會先在背景跑一批。
      const s = requireSuperAdmin(ctx);
      const cur = await loadJob(ctx.db);
      if (action === "start") {
        if (!ctx.env.IMAGES) return fail(503, "images_not_ready", "圖片轉檔服務尚未啟用");
        await saveJob(ctx.db, { running: true, startedAt: cur.running ? cur.startedAt : new Date().toISOString(), stoppedAt: null });
        if (ctx.defer) ctx.defer(runRecompress(ctx.env, ctx.db, 25).catch(() => undefined));
      } else await saveJob(ctx.db, { running: false, startedAt: cur.startedAt, stoppedAt: new Date().toISOString() });
      await audit(ctx.db, s.sub, `recompress.${action}`, "cover_media", "all").run();
      return recompressStatus(ctx.db);
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-media\/([\w-]{1,40})\/poster$/,
    async (ctx, [id]) => {
      // 影片的預覽圖（第一格畫面，瀏覽器擷取）：影片還沒載入時先顯示它。
      const row = await ctx.db.prepare("SELECT owner_kind, center_key, owner_key, scope, kind, poster_key FROM cover_media WHERE id = ?").bind(id).first<CoverRow>();
      if (!row || row.kind !== "video") return fail(404, "not_found", "找不到這支影片");
      const s = await requireCoverRowOwner(ctx, row);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 2 * 1024 * 1024) fail(413, "invalid_size", "預覽圖需在 2MB 以內");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG 或 PNG 圖片");
      const key = `album/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${img.type === "image/png" ? "png" : "jpg"}`;
      await bucket.put(key, data.buffer as ArrayBuffer, { httpMetadata: { contentType: img.type } });
      await ctx.db.prepare("UPDATE cover_media SET poster_key = ? WHERE id = ?").bind(key, id).run();
      if (row.poster_key) await bucket.delete(row.poster_key).catch(() => undefined);
      void s;
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-media\/([\w-]{1,40})\/meta$/,
    async (ctx, [id]) => {
      // 上傳時瀏覽器讀出的原始檔資訊與 EXIF（杜杜龍 2026-11-24）：存成 JSON，給圖片「資訊」面板顯示。
      const row = await ctx.db.prepare("SELECT owner_kind, center_key, owner_key, scope, kind FROM cover_media WHERE id = ?").bind(id).first<CoverRow>();
      if (!row) return fail(404, "not_found", "找不到這張照片");
      await requireCoverRowOwner(ctx, row);
      const body = await readJson<{ exif?: unknown; file?: unknown }>(ctx.req);
      const meta = JSON.stringify({ exif: body.exif && typeof body.exif === "object" ? body.exif : {}, file: body.file && typeof body.file === "object" ? body.file : {} });
      if (meta.length > 12000) return fail(413, "too_large", "資訊太大");
      await ctx.db.prepare("UPDATE cover_media SET meta = ? WHERE id = ?").bind(meta, id).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/(?:admin\/)?cover-media\/([\w-]{1,40})\/info$/,
    async (ctx, [id]) => coverMediaInfo(ctx, id),
  ],
  [
    "GET",
    /^\/image-info$/,
    async (ctx) => imageInfoByKey(ctx),
  ],
  [
    "POST",
    /^\/admin\/cover-media\/order$/,
    async (ctx) => {
      // 排序：ids＝新的完整順序（只重排這個封面自己的項目；不在清單裡的排最後）。
      const o = await requireCoverOwner(ctx, true);
      const body = await readJson<{ ids?: unknown }>(ctx.req);
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
      const cur = (await coverItems(ctx.db, o.kind, o.lookup, o.scope)).map((x) => x.id);
      const next = [...ids.filter((x) => cur.includes(x)), ...cur.filter((x) => !ids.includes(x))];
      await ctx.db.batch(next.map((id, i) => ctx.db.prepare("UPDATE cover_media SET position = ? WHERE id = ?").bind(i, id)));
      return { items: await coverItems(ctx.db, o.kind, o.lookup) };
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-media\/([\w-]{1,40})\/replace$/,
    async (ctx, [id]) => {
      // 更換照片（杜杜龍 2026-11-23）：內文是新的圖片檔（瀏覽器已壓縮）。綁定課程的 EDM 同時換掉那堂課的 EDM。?w&h
      const row = await ctx.db.prepare("SELECT owner_kind, center_key, owner_key, kind, r2_key, course_id FROM cover_media WHERE id = ?").bind(id).first<CoverRow & { r2_key: string; course_id: string | null }>();
      if (!row) return fail(404, "not_found", "找不到這個項目");
      if (row.kind !== "image") return fail(400, "image_only", "只能更換照片");
      const s = await requireCoverRowOwner(ctx, row);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 8 * 1024 * 1024) fail(413, "invalid_size", "圖片大小需在 8MB 以內（上傳時會自動壓縮）");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, row.course_id ? "edm" : "center");
      const ext = renameForType("x.jpg", shrunk.type).split(".").pop();
      const key = row.course_id ? `edm/${row.course_id}/${crypto.randomUUID()}.${ext}` : `album/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${ext}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const size = imageSize(new Uint8Array(shrunk.data as ArrayBuffer)) ?? { width: dim(ctx.url.searchParams.get("w")), height: dim(ctx.url.searchParams.get("h")) };
      await ctx.db.batch([
        ctx.db.prepare("UPDATE cover_media SET r2_key = ?, width = ?, height = ?, bytes = ?, ocr_status = CASE WHEN owner_key LIKE 'rcp:%' THEN 'skip' ELSE '' END, ocr_text = '', event_date = NULL WHERE id = ?").bind(key, size.width, size.height, shrunk.data.byteLength, id),
        ...(row.course_id ? [ctx.db.prepare("UPDATE courses SET edm_key = ?, cover_rect = NULL, art_version = art_version + 1 WHERE id = ?").bind(key, row.course_id)] : []),
        audit(ctx.db, s.sub, "cover_media.replace", row.owner_kind, row.center_key ?? row.owner_key, id),
      ]);
      const shared = await ctx.db.prepare("SELECT 1 AS ok FROM center_art WHERE edm_key = ? OR cover_key = ?").bind(row.r2_key, row.r2_key).first();
      if (!shared) await bucket.delete(row.r2_key).catch(() => undefined);
      const kind = row.owner_kind as CoverMediaKind;
      return { id, items: await coverItems(ctx.db, kind, kind === "center" ? row.center_key ?? "" : row.owner_key) };
    },
  ],
  [
    "GET",
    /^\/cover-media\/config$/,
    async (ctx) => {
      // 中心封面「是否輪播 EDM」（杜杜龍 2026-11-23）：公開讀取；沒有設定＝預設打勾（true）。?center=中心名稱
      const key = (ctx.url.searchParams.get("center") ?? "").trim().slice(0, 100);
      if (!key) return { showEdm: true };
      const row = await ctx.db.prepare("SELECT show_edm FROM center_cover_cfg WHERE center_key = ?").bind(centerKey(key)).first<{ show_edm: number }>();
      return { showEdm: row ? row.show_edm === 1 : true };
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-media\/config$/,
    async (ctx) => {
      // 設定中心封面要不要連 EDM 分頁的照片一起輪播；權限＝能編輯該中心封面的人。body: { kind: "center", key, showEdm }
      const o = await requireCoverOwner(ctx, true);
      if (o.kind !== "center") return fail(400, "center_only", "只有中心封面可以設定");
      const body = await readJson<{ showEdm?: unknown }>(ctx.req);
      const show = body.showEdm === false ? 0 : 1;
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO center_cover_cfg (center_key, show_edm) VALUES (?, ?) ON CONFLICT(center_key) DO UPDATE SET show_edm = excluded.show_edm").bind(o.lookup, show),
        audit(ctx.db, o.s.sub, "cover_media.show_edm", "center", o.lookup, String(show)),
      ]);
      return { showEdm: show === 1 };
    },
  ],
  [
    "GET",
    /^\/cover-media\/([\w-]{1,40})\/can-delete$/,
    async (ctx, [id]) => {
      // 看圖畫面要不要顯示「刪除」鈕（杜杜龍 2026-12-07）：上傳者本人、管理這個相簿的人或超級管理員；綁定課程的 EDM 不能刪（只能更換）。沒登入一律 false。
      if (!ctx.session) return { canDelete: false };
      const row = await ctx.db.prepare("SELECT owner_kind, center_key, owner_key, scope, created_by, course_id FROM cover_media WHERE id = ?").bind(id).first<CoverRow & { created_by: string | null; course_id: string | null }>();
      return { canDelete: !!row && !row.course_id && (await mayDeleteCover(ctx, ctx.session, row)) };
    },
  ],
  [
    "DELETE",
    /^\/admin\/cover-media\/([\w-]{1,40})$/,
    async (ctx, [id]) => {
      const row = await ctx.db.prepare("SELECT owner_kind, center_key, owner_key, r2_key, poster_key, course_id, created_by FROM cover_media WHERE id = ?").bind(id).first<CoverRow & { r2_key: string; course_id: string | null; created_by: string | null }>();
      if (!row) return fail(404, "not_found", "找不到這個項目");
      // 誰可以刪（杜杜龍 2026-12-07）：上傳者可以刪自己上傳的照片，超級管理員可以刪所有人的照片；管理這個相簿的人（中心、課程管理者）也照舊可以刪（同日杜杜龍指示改回）。
      const s = requireMember(ctx);
      if (!(await mayDeleteCover(ctx, s, row))) return fail(403, "forbidden", "只有上傳者本人、管理這個相簿的人或超級管理員可以刪除這張照片");
      // 綁定課程的 EDM 不能刪（杜杜龍 2026-11-23），只能更換照片。
      if (row.course_id) return fail(409, "bound_to_course", "這張 EDM 已經綁定課程，無法刪除，只能更換照片");
      await ctx.db.batch([ctx.db.prepare("DELETE FROM cover_media WHERE id = ?").bind(id), audit(ctx.db, s.sub, "cover_media.delete", row.owner_kind, row.center_key ?? row.owner_key, id)]);
      // 檔案徹底刪除；中心原本的首頁圖（相簿第一張）還被中心首頁圖設定用著時不刪。
      for (const k of [row.r2_key, row.poster_key]) {
        if (!k) continue;
        const shared = await ctx.db.prepare("SELECT 1 AS ok FROM center_art WHERE edm_key = ? OR cover_key = ?").bind(k, k).first();
        if (!shared) await ctx.env.MEDIA?.delete(k).catch(() => undefined);
      }
      const kind = row.owner_kind as CoverMediaKind;
      return { items: await coverItems(ctx.db, kind, kind === "center" ? row.center_key ?? "" : row.owner_key) };
    },
  ],
];

/**
 * 「我的空間」（杜杜龍 2026-12-20 檔案儲存統一）：空間總覽、重複檔案、很久沒人打開、自己的回收桶；超級管理員另外看背景整理進度與圖片回收桶。
 * 規則見 docs/rules/file-manager.md「六之十三」。
 */
import type { Handler } from "../api-core.ts";
import { fail, readJson, requireSuperAdmin, type Ctx } from "../core/base.ts";
import { MB, pubUrl } from "../core/course-admin.ts";
import { listTrash, purgeTrash, restoreFiles } from "../core/files.ts";
import { dedupeImages, imageStoreStatus, listImageTrash, restoreImages } from "../core/image-store.ts";
import { lockerMigrateLeft } from "../core/locker-migrate.ts";
import { quotaFor } from "../core/locker-quota.ts";
import { requireLockerEdit } from "../core/locker.ts";
import { LOCKER_KINDS, type LockerKind } from "../contract/locker.ts";
import { STORAGE_STALE_DAYS, type ImageTrashItem, type StorageItemBrief, type StorageOverview } from "../contract/storage.ts";
import type { FileTrashRow } from "../contract/files.ts";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const idsOf = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && /^[\w-]{1,80}$/.test(x)).slice(0, 200) : []);

/** 看誰的空間：沒給＝自己；給了別人的＝要有那個儲存櫃的管理權（超級管理員）。 */
async function ownerOf(ctx: Ctx, raw: string | null): Promise<string> {
  const s = ctx.session ?? fail(401, "unauthenticated", "請先登入");
  const owner = str(raw, 80) || s.sub;
  if (owner !== s.sub) await requireLockerEdit(ctx, owner);
  return owner;
}
type BriefRow = { id: string; name: string; kind: LockerKind; bytes: number; created_at: string; folder_id: string };
const brief = (r: BriefRow): StorageItemBrief => ({ id: r.id, name: r.name, kind: r.kind, bytes: r.bytes, createdAt: r.created_at, folderId: r.folder_id });

export async function storageOverview(ctx: Ctx, owner: string): Promise<StorageOverview> {
  const db = ctx.db;
  const staleBefore = new Date(Date.now() - STORAGE_STALE_DAYS * 86400_000).toISOString();
  const [kinds, dupRows, stale, trash, q] = await Promise.all([
    db.prepare("SELECT kind, COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM locker_items WHERE owner_sub = ? GROUP BY kind").bind(owner).all<{ kind: LockerKind; n: number; b: number }>(),
    db
      .prepare(
        `SELECT id, name, kind, bytes, created_at, folder_id, COALESCE(blob_hash, content_hash) AS g FROM locker_items
         WHERE owner_sub = ?1 AND kind != 'link' AND COALESCE(blob_hash, NULLIF(content_hash, '')) IN (
           SELECT COALESCE(blob_hash, NULLIF(content_hash, '')) AS g FROM locker_items WHERE owner_sub = ?1 AND kind != 'link' AND COALESCE(blob_hash, NULLIF(content_hash, '')) IS NOT NULL GROUP BY g HAVING COUNT(*) > 1 ORDER BY MAX(bytes) DESC LIMIT 20)
         ORDER BY created_at`,
      )
      .bind(owner)
      .all<BriefRow & { g: string }>(),
    db.prepare("SELECT id, name, kind, bytes, created_at, folder_id FROM locker_items WHERE owner_sub = ? AND views = 0 AND created_at < ? AND kind != 'link' ORDER BY bytes DESC LIMIT 30").bind(owner, staleBefore).all<BriefRow>(),
    db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM file_trash WHERE owner_sub = ?").bind(owner).first<{ n: number; b: number }>(),
    quotaFor(ctx.env, db, owner),
  ]);
  const staleSum = await db.prepare("SELECT COALESCE(SUM(bytes), 0) AS b FROM locker_items WHERE owner_sub = ? AND views = 0 AND created_at < ? AND kind != 'link'").bind(owner, staleBefore).first<{ b: number }>();
  const groups = new Map<string, StorageItemBrief[]>();
  for (const r of dupRows.results) groups.set(r.g, [...(groups.get(r.g) ?? []), brief(r)]);
  const dups = [...groups.values()].map((items) => ({ bytes: items[0]!.bytes, items }));
  const used = kinds.results.reduce((n, r) => n + r.b, 0);
  const out: StorageOverview = {
    ownerSub: owner,
    used,
    quota: q.source === "none" ? used : Math.round(q.gb * 1024 * MB),
    ...(q.source === "unknown" ? { quotaUnsure: true as const } : {}),
    byKind: LOCKER_KINDS.map((k) => {
      const r = kinds.results.find((x) => x.kind === k);
      return { kind: k, count: r?.n ?? 0, bytes: r?.b ?? 0 };
    }),
    dups,
    dupBytes: dups.reduce((n, g) => n + g.bytes * (g.items.length - 1), 0),
    stale: stale.results.map(brief),
    staleBytes: staleSum?.b ?? 0,
    trash: { count: trash?.n ?? 0, bytes: trash?.b ?? 0 },
  };
  if (ctx.session?.roles.includes("super_admin")) out.admin = { lockerMigrate: await lockerMigrateLeft(db), images: await imageStoreStatus(db) };
  return out;
}

export const storageRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/storage\/overview$/, async (ctx): Promise<StorageOverview> => storageOverview(ctx, await ownerOf(ctx, ctx.url.searchParams.get("owner")))],
  ["GET", /^\/storage\/trash$/, async (ctx): Promise<{ rows: FileTrashRow[] }> => ({ rows: await listTrash(ctx, await ownerOf(ctx, ctx.url.searchParams.get("owner"))) })],
  [
    "POST",
    /^\/storage\/trash\/restore$/,
    async (ctx) => {
      const b = await readJson<{ owner?: unknown; ids?: unknown }>(ctx.req);
      const owner = await ownerOf(ctx, str(b.owner, 80));
      return { ok: true, count: await restoreFiles(ctx.db, idsOf(b.ids), undefined, owner) };
    },
  ],
  [
    "POST",
    /^\/storage\/trash\/purge$/,
    async (ctx) => {
      // 永久刪除（畫面要打字 ok 才能按，救不回來）。
      const b = await readJson<{ owner?: unknown; ids?: unknown }>(ctx.req);
      const owner = await ownerOf(ctx, str(b.owner, 80));
      return { ok: true, count: await purgeTrash(ctx.env, ctx.db, idsOf(b.ids), undefined, owner) };
    },
  ],
  [
    "GET",
    /^\/storage\/admin\/image-trash$/,
    async (ctx): Promise<{ rows: ImageTrashItem[] }> => {
      requireSuperAdmin(ctx);
      return { rows: (await listImageTrash(ctx.db)).map((r) => ({ ...r, url: pubUrl(r.key, 0) })) };
    },
  ],
  [
    "POST",
    /^\/storage\/admin\/image-trash\/restore$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ keys?: unknown }>(ctx.req);
      const keys = Array.isArray(b.keys) ? b.keys.filter((k): k is string => typeof k === "string").slice(0, 200) : [];
      return { ok: true, count: await restoreImages(ctx.db, keys) };
    },
  ],
  [
    "POST",
    /^\/storage\/admin\/dedupe$/,
    async (ctx) => {
      // 立刻整理一次「同內容只存一份」（平常每天凌晨自動跑）。
      requireSuperAdmin(ctx);
      return { ok: true, ...(await dedupeImages(ctx.env, ctx.db, { budgetMs: 25_000 })) };
    },
  ],
];

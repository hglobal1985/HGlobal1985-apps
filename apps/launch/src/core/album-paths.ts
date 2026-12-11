/**
 * 「檔案與相簿」的資料夾網址（杜杜龍 2026-12-11）：每一層都有自己的網址名稱，網址＝/album/上一層…/這一層（繼承上一層）。
 * - 預設名稱：類別用代碼（edm、schedule、cover、series、course、block、treasure、person、recipe），資料夾與相簿用名稱；
 *   超級管理員可以替每一層自訂（存在 album_slugs）。同一層撞名時，後面的自動加 -2、-3。
 * - Line儲存櫃：會員資料夾用 lockers.slug（預設＝姓名），裡面的資料夾用 locker_folders.slug（預設＝資料夾名稱）。
 */
import type { AlbumFolder, AlbumsResponse } from "../contract.ts";
import type { D1Database } from "../d1.ts";

export const ALBUM_SLUG_MAX = 40;
/** 網址名稱：中文、英文、數字、連字號；空白與會讓網址壞掉的符號換成連字號。清完是空的＝不能用。 */
export function cleanSlug(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.normalize("NFKC").trim().replace(/[\s/\\?#%&=+:;,.'"`<>|*[\]{}()！？、，。：；「」『』（）]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, ALBUM_SLUG_MAX).replace(/-+$/g, "");
}
const low = (s: string) => s.toLowerCase();
export const lastSeg = (p: string) => p.slice(p.lastIndexOf("/") + 1);
export const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

export async function albumSlugMap(db: D1Database): Promise<Map<string, string>> {
  try {
    const { results } = await db.prepare("SELECT target, slug FROM album_slugs").all<{ target: string; slug: string }>();
    return new Map(results.map((r) => [r.target, r.slug]));
  } catch {
    return new Map(); // 資料表還沒建好
  }
}

/** 替相簿總覽裡的每個類別、資料夾、自建相簿補上網址路徑（path，不含最前面的 /album/）。 */
export function withPaths(idx: AlbumsResponse, slugs: Map<string, string>): void {
  const customs = idx.customs ?? [];
  const kids = new Map<string, AlbumFolder[]>();
  for (const c of customs) kids.set(c.parent ?? "", [...(kids.get(c.parent ?? "") ?? []), c]);
  const base = (f: AlbumFolder) => slugs.get(f.id) || cleanSlug(f.urlName ?? f.title) || cleanSlug(f.id) || "folder";
  const place = (list: AlbumFolder[], parentPath: string, taken: Set<string>, depth: number) => {
    // 順序固定（自訂名稱的先佔位，其他照編號），同一個資料夾每次算出來的網址都一樣。
    const sorted = [...list].sort((a, b) => Number(slugs.has(b.id)) - Number(slugs.has(a.id)) || a.id.localeCompare(b.id));
    for (const f of sorted) {
      const b = base(f);
      let s = b;
      for (let i = 2; taken.has(low(s)) && i < 1000; i++) s = `${b}-${i}`;
      taken.add(low(s));
      f.path = parentPath ? `${parentPath}/${s}` : s;
      if (depth < 20) place(kids.get(f.id) ?? [], f.path, new Set(), depth + 1);
    }
  };
  const top = new Set<string>();
  idx.recipePath = slugs.get("group:recipe") || "recipe";
  top.add(low(idx.recipePath));
  for (const g of idx.groups) {
    g.path = slugs.get(`group:${g.id}`) || g.id;
    top.add(low(g.path));
  }
  place(kids.get("") ?? [], "", top, 0);
  for (const g of idx.groups) place([...(kids.get(`group:${g.id}`) ?? []), ...g.folders], g.path!, new Set(), 0);
}

export type AlbumNode = { id: string; path: string; kind: "group" | "folder" | "locker"; group: string | null; folder: AlbumFolder | null };
/** 總覽裡所有有網址的東西（類別、資料夾、自建相簿、會員的儲存櫃）。 */
export function albumNodes(idx: AlbumsResponse): AlbumNode[] {
  const out: AlbumNode[] = [];
  if (idx.recipePath) out.push({ id: "group:recipe", path: idx.recipePath, kind: "group", group: "recipe", folder: null });
  const customs = idx.customs ?? [];
  const byId = new Map<string, AlbumFolder>(customs.map((c) => [c.id, c]));
  const groupOfFolder = new Map<string, string>();
  for (const g of idx.groups) {
    if (g.path) out.push({ id: `group:${g.id}`, path: g.path, kind: "group", group: g.id, folder: null });
    for (const f of g.folders) {
      groupOfFolder.set(f.id, g.id);
      if (f.path) out.push({ id: f.id, path: f.path, kind: "folder", group: g.id, folder: f });
    }
  }
  // 自建相簿屬於哪個類別：一路往上找到 group:類別 或一般資料夾；放在首頁的沒有類別。
  const groupOf = (f: AlbumFolder): string | null => {
    let p = f.parent ?? "";
    for (let i = 0; i < 25; i++) {
      if (!p) return null;
      if (p.startsWith("group:")) return p.slice(6);
      if (groupOfFolder.has(p)) return groupOfFolder.get(p)!;
      const up = byId.get(p);
      if (!up) return null;
      p = up.parent ?? "";
    }
    return null;
  };
  for (const c of customs) if (c.path) out.push({ id: c.id, path: c.path, kind: c.kind === "locker" ? "locker" : "folder", group: groupOf(c), folder: c });
  return out;
}

/**
 * 「Line儲存櫃」這個相簿的網址路徑（不用整個相簿總覽就能算，給儲存櫃畫面用）：
 * 它放在首頁＝自己的名稱；放在某個類別或別的自建相簿裡＝上一層＋自己。上層是一般資料夾（中心、課程…）就不算（回 null，畫面不顯示美化網址）。
 */
export async function customAlbumPath(db: D1Database, albumId: string): Promise<string | null> {
  const slugs = await albumSlugMap(db);
  const parts: string[] = [];
  let id = albumId;
  for (let i = 0; i < 20; i++) {
    const row = await db.prepare("SELECT parent, name FROM custom_albums WHERE id = ?").bind(id).first<{ parent: string; name: string }>();
    if (!row) return null;
    parts.unshift(slugs.get(`album:${id}`) || cleanSlug(row.name) || id);
    if (!row.parent) return parts.join("/");
    if (row.parent.startsWith("group:")) return [slugs.get(row.parent) || row.parent.slice(6), ...parts].join("/");
    if (!row.parent.startsWith("album:")) return null;
    id = row.parent.slice(6);
  }
  return null;
}

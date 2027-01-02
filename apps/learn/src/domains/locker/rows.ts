/** 檔案在資料庫的樣子，和給畫面看的樣子。清單、檔案頁、搜尋、聊天都用這一份欄位。 */
import { cleanRule, type DownloadWho, type FileKind, justMembers, type LockerFile, type LockerFolder, type LockerLevel, type SqlValue, isChatFolder, twDay, videoLink } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { parse, rows } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { youtubeThumb } from "../../kernel/webpage.ts";
import { rawUrl } from "./raw.ts";

/** 圖上的字滿這麼多才當成海報，讀到的日期才算活動日期（照片裡的招牌、衣服上也會有幾個字）。 */
export const POSTER_TEXT = 12;
export type FileRow = {
  id: string; owner_id: string; folder_id: string; kind: FileKind; name: string; file_key: string | null; hash: string | null; thumb: string | null;
  url: string | null; embed_url: string | null; mime: string; bytes: number; width: number; height: number; seconds: number;
  /** 直接放進課程檔案下載的：誰可以下載；空白＝照預設。 */
  save_who: DownloadWho;
  level: LockerLevel; rule_json: string | null; pending: number; source: "line" | "upload" | "chat"; code: string;
  taken_on: string | null; happened_on: string | null; todo: string; grab: "" | "doing" | "fail"; grab_note: string; by_id: string; created_at: string;
};
/** 縮圖跟著檔案庫走（同一份內容只做一次）；活動日期從圖上的字來，字太少的（只有相機壓的日期）不算。 */
export const FILES = `SELECT f.id, f.owner_id, f.folder_id, f.kind, f.name, f.file_key, f.hash, COALESCE(f.thumb_key, b.thumb_key) AS thumb, f.url, f.embed_url, f.mime, f.bytes, f.width, f.height, f.seconds,
 f.level, f.rule_json, f.pending, f.source, f.code, f.taken_on, CASE WHEN length(t.text) >= ${POSTER_TEXT} THEN t.happened_on END AS happened_on, f.todo, f.grab, f.grab_note, f.by_id, f.save_who, f.created_at
 FROM locker_files f LEFT JOIN blobs b ON b.hash = f.hash LEFT JOIN image_texts t ON t.image = f.file_key`;
export const filesBy = (b: Base, where: string, ...v: SqlValue[]): Promise<FileRow[]> => rows<FileRow>(b.db, `${FILES} WHERE ${where}`, ...v);
export const filesOf = (b: Base, ids: readonly string[]): Promise<FileRow[]> => (ids.length ? filesBy(b, "f.id IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL", JSON.stringify(ids)) : Promise.resolve([]));

/** YouTube、乾淨世界的影片編號。 */
export function refOf(r: Pick<FileRow, "kind" | "url">): string | undefined {
  const v = (r.kind === "youtube" || r.kind === "ganjing") && r.url ? videoLink(r.url) : null;
  return v?.type === "youtube" || v?.type === "gj" ? v.ref : undefined;
}
/** 縮圖寫的日期：活動日期 > 拍攝日期 > 存進來那天。 */
/** 「自訂」裡只有所有會員：畫面直接寫「所有會員」。 */
export const allOf = (r: { level: LockerLevel; rule_json: string | null }): { all?: true } => (r.level === "custom" && justMembers(cleanRule(parse(r.rule_json, null))) ? { all: true } : {});
export const dayOf = (r: Pick<FileRow, "happened_on" | "taken_on" | "created_at">): string => r.happened_on ?? r.taken_on ?? twDay(Date.parse(r.created_at));
export async function thumbOf(env: Env, r: Pick<FileRow, "thumb" | "kind" | "url" | "file_key">): Promise<string | null> {
  if (r.thumb) return rawUrl(env, r.thumb);
  const ref = r.kind === "youtube" ? refOf(r) : undefined;
  // 剛傳好、縮圖還沒做出來的照片：先給原圖，畫面上不會空一格。
  return ref ? youtubeThumb(ref) : r.kind === "image" ? rawUrl(env, r.file_key) : null;
}
/** edit＝這個人可以整理這一櫃：別人的 YouTube 影片只給編號（在站內看），不給原本的網址。 */
export async function toFile(env: Env, r: FileRow, edit = false): Promise<LockerFile> {
  const ref = refOf(r);
  return {
    id: r.id, kind: r.kind, name: r.name, folder: r.folder_id, owner: r.owner_id, code: r.code, thumb: await thumbOf(env, r), bytes: r.bytes, width: r.width, height: r.height, seconds: r.seconds,
    level: r.level, ...allOf(r), source: r.source, at: r.created_at, day: dayOf(r),
    // 視頻號下載成影片以後，原本的網址只在「資訊」裡看得到：它已經是影片，不是連結了。
    ...(r.url && !r.file_key ? { link: ref && !edit ? null : r.url } : {}), ...(ref ? { ref } : {}), ...(r.embed_url ? { embed: true as const } : {}), ...(r.pending ? { pending: true as const } : {}), ...(r.grab ? { grab: r.grab } : {}),
  };
}

export type FolderRow = { id: string; owner_id: string; parent_id: string; name: string; slug: string | null; level: LockerLevel; rule_json: string | null; created_at: string };
export const foldersOf = (b: Base, owner: string): Promise<FolderRow[]> => rows<FolderRow>(b.db, "SELECT id, owner_id, parent_id, name, slug, level, rule_json, created_at FROM locker_folders WHERE owner_id = ? ORDER BY name", owner);
/** 網址上的名字：自訂的，或直接用資料夾的名字。 */
export const folderSlug = (f: Pick<FolderRow, "slug" | "name">): string => f.slug || f.name.trim().replace(/[\s/\\?#%&]+/g, "-");
export const toFolder = (f: FolderRow, n = 0): LockerFolder => ({ id: f.id, parent: f.parent_id, name: f.name, slug: folderSlug(f), level: f.level, ...allOf(f), n });
/** 從最外層一路走到這個資料夾；編號不存在（或繞成一圈）時走到哪裡算哪裡。 */
export function pathTo(list: readonly FolderRow[], id: string): FolderRow[] {
  const byId = new Map(list.map((f) => [f.id, f]));
  const out: FolderRow[] = [];
  for (let f = byId.get(id); f && !out.includes(f); f = byId.get(f.parent_id)) out.unshift(f);
  return out;
}
/** 這個資料夾和底下每一層。 */
export function underOf(list: readonly FolderRow[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of list) if (out.has(f.parent_id) && !out.has(f.id)) (out.add(f.id), (grew = true));
  }
  return out;
}
/**
 * 創辦人的東西一律「寰宇白金以上」，連聊天傳的也是；但聊天是兩個人的事，還放在「聊天檔案」裡的不列給別人看
 * （本人看得到；要給大家看，搬出那個資料夾就可以）。
 */
export const chatOnly = (r: Pick<FileRow, "folder_id" | "level">): boolean => isChatFolder(r.folder_id) && r.level === "platinum";

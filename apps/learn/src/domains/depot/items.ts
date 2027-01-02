/**
 * 檔案庫裡有哪些檔案：課程裡的（直接從記憶體的目錄列）加上直接放進來的（locker_files，主人寫 depot）。
 * 同一份內容放在好幾堂課只列一個。誰看得到：課程的問課程那一套（gate），直接放進來的問雲端檔案那一套（see.ts）。
 */
import { DEPOT, type DepotFile, type DepotType, type DownloadGate, type FileKind, depotType, isListed, isSuper, kindOfFile, type DownloadWho } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { isNas } from "../media/nas.ts";
import { many, rows, st } from "../../kernel/db.ts";
import type { CourseGate } from "../catalog/access.ts";
import { coverOf, lessonPic, secondsOf } from "../catalog/cards.ts";
import type { Attach, Catalog, Lesson } from "../catalog/types.ts";
import { rawUrl } from "../locker/raw.ts";
import { allOf, FILES, type FileRow, type FolderRow, thumbOf } from "../locker/rows.ts";
import { type Eyes, eyesOf, lockText, mayEdit } from "../locker/see.ts";
import { lessonPath } from "../social/talk.ts";
import { TAGS, type TagBook, type TagRow, tagBook } from "./tags.ts";

export type Use = { l: Lesson; f: Attach };
export type Item = {
  id: string;
  /** 記標籤、資料夾、次數用的編號：同一份內容放在好幾堂課時有好幾個。 */
  ids: string[];
  name: string;
  kind: FileKind;
  type: Exclude<DepotType, "all">;
  size: number;
  seconds: number;
  at: string;
  key: string | null;
  /** 課程清單裡的雲端文件：沒有檔案，只有原本的網址。 */
  url: string | null;
  uses: Use[];
  own: FileRow | null;
  /** 自己貼的加上課程帶來的；auto＝課程帶來的（要到課程裡改）。 */
  tags: Set<number>;
  auto: Set<number>;
  folder: string;
  note: string;
  views: number;
  downloads: number;
};
type Group = Pick<Item, "id" | "ids" | "name" | "kind" | "type" | "size" | "seconds" | "at" | "key" | "url" | "uses">;

/** 舊資料有些只寫「檔案」：看副檔名就知道是什麼。 */
export const kindIn = (f: Pick<Attach, "name" | "type" | "contentType">): FileKind => (f.type === "file" || !f.type ? kindOfFile(f.name, f.contentType).kind : (f.type as FileKind));
const groups = new WeakMap<Catalog, Group[]>();
/**
 * 課程裡的檔案（聲音檔不列：那是課程的錄音，在課程裡聽）。同一份目錄只整理一次。
 * 連結只有打開「也放進課程檔案下載」的清單才列，影片網站的一律不列。
 */
export function courseFiles(cat: Catalog): Group[] {
  const had = groups.get(cat);
  if (had) return had;
  const by = new Map<string, Group>();
  for (const x of cat.list) {
    if (!isListed(x)) continue;
    for (const l of x.lessons)
      for (const f of l.files) {
        const url = f.kind === "link" && x.inDepot ? f.url : null;
        const id = f.kind === "file" ? f.key : url && `url:${url}`;
        if (!id) continue;
        const g = by.get(id);
        if (g) {
          if (!g.ids.includes(f.id)) g.ids.push(f.id), g.uses.push({ l, f });
          if (f.at > g.at) g.at = f.at;
          continue;
        }
        const kind = kindIn(f);
        if (kind === "audio" || (url && depotType(kind) === "video")) continue;
        by.set(id, { id: f.id, ids: [f.id], name: f.name, kind, type: depotType(kind), size: f.size, seconds: f.main && kind === "video" ? secondsOf(l) : 0, at: f.at, key: url ? null : f.key, url, uses: [{ l, f }] });
      }
  }
  const out = [...by.values()];
  groups.set(cat, out);
  return out;
}

type Kept = { file_id: string; folder_id: string; note: string; views: number; downloads: number };
export type Shelf = { items: Item[]; byId: Map<string, Item>; tags: TagBook; folders: FolderRow[]; cat: Catalog };
/** 全部的檔案（還沒有看誰看得到）。每次都現讀：總共幾百列，讀一趟就好，改了馬上看得到。 */
export async function shelfOf(b: Base): Promise<Shelf> {
  const all = "viewer" in b && mayEdit((b as Ctx).viewer, DEPOT);
  const cat = await b.catalog();
  const [own, seen, folders, kept, put, tagRows] = await many<[FileRow, { id: string; views: number }, FolderRow, Kept, { file_id: string; tag_no: number }, TagRow]>(
    b.db,
    // 「只有管理員」的只讀給可以整理的人：NAS 登記進來、還沒開放的有好幾千支，不可以拖慢其他人。
    st(b.db, `${FILES} WHERE f.owner_id = ? AND f.deleted_at IS NULL${all ? "" : " AND f.level <> 'private'"} ORDER BY f.created_at DESC LIMIT ${all ? 20_000 : 5000}`, DEPOT),
    st(b.db, "SELECT f.id, n.views FROM locker_files f CROSS JOIN counts n ON n.kind = 'file' AND n.target_id = f.id WHERE f.owner_id = ?", DEPOT),
    st(b.db, "SELECT id, owner_id, parent_id, name, slug, level, rule_json, created_at FROM locker_folders WHERE owner_id = ? ORDER BY name", DEPOT),
    st(b.db, "SELECT file_id, folder_id, note, views, downloads FROM depot_files"),
    st(b.db, "SELECT file_id, tag_no FROM depot_file_tags"),
    st(b.db, TAGS),
  );
  const tags = await tagBook(b, cat, tagRows);
  const at = new Map(kept.map((k) => [k.file_id, k]));
  const stuck = new Map<string, number[]>();
  for (const x of put) stuck.set(x.file_id, [...(stuck.get(x.file_id) ?? []), x.tag_no]);
  const views = new Map(seen.map((x) => [x.id, x.views]));
  const real = new Set(folders.map((f) => f.id));
  const full = (g: Group, row: FileRow | null): Item => {
    const mine = g.ids.flatMap((id) => at.get(id) ?? []);
    const auto = new Set(g.uses.flatMap((u) => tags.auto(u.l)));
    const own = g.ids.flatMap((id) => stuck.get(id) ?? []).flatMap((no) => tags.at(no)?.no ?? []);
    const folder = row ? row.folder_id : (mine.find((k) => k.folder_id)?.folder_id ?? "");
    return {
      ...g, own: row, auto, tags: new Set([...auto, ...own]), folder: real.has(folder) ? folder : "", note: mine.find((k) => k.note)?.note ?? "",
      views: mine.reduce((n, k) => n + k.views, 0) + (row ? (views.get(row.id) ?? 0) : 0), downloads: mine.reduce((n, k) => n + k.downloads, 0),
    };
  };
  const items = [
    ...courseFiles(cat).map((g) => full(g, null)),
    ...own.map((r) => full({ id: r.id, ids: [r.id], name: r.name, kind: r.kind, type: depotType(r.kind), size: r.bytes, seconds: r.seconds, at: r.created_at, key: r.file_key, url: r.file_key ? null : r.url, uses: [] }, r)),
  ];
  return { items, byId: new Map(items.flatMap((x) => x.ids.map((id) => [id, x] as const))), tags, folders, cat };
}

/** 這個人看不看得到：null＝不列出來；lock＝列出來但是打不開（寫原因）。use＝帶他去哪一堂。 */
export type Look = { lock?: DepotFile["lock"]; use?: Use };
export type Looks = (x: Item) => Look | null;
export async function looksOf(c: Ctx, s: Shelf): Promise<Looks & Seeing> {
  const [g, eyes, nas] = await Promise.all([c.gate(), eyesOf(c, [...s.items.flatMap((x) => x.own ?? []), ...s.folders]), c.settings("nas")]);
  const look = (x: Item): Look | null => {
    if (x.own) {
      // 打不開的也列出來、寫原因；只有管理員看得到的不列。
      const text = lockText(c, eyes, x.own);
      return !text ? {} : eyes.listed(x.own) ? { lock: { why: eyes.unsure ? "busy" : c.viewer ? "level" : "login", text } } : null;
    }
    let shut: Look | null = null;
    for (const use of x.uses) {
      const gate = g.lesson(use.l);
      // 看得到這門課就能打開來看，沒登入的也一樣；能不能下載另外看（toFiles 的 save）。
      const can = gate.open ? g.look(use.l.course, use.f) : null;
      if (can?.open) return { use };
      if (can) shut ??= { use, lock: { why: can.why === "login" || can.why === "busy" ? can.why : "level", text: can.title } };
      // 打不開的人也看得到有這些檔案，寫原因（杜杜龍 2026-12-27：每個人看到的清單一樣）。
      else if (gate.see) shut ??= { use, lock: { why: gate.why ?? "busy", text: gate.text } };
    }
    return shut;
  };
  return Object.assign(look, { eyes, g, edit: mayEdit(c.viewer, DEPOT), nasSave: nas.saveWho });
}
/** nasSave＝NAS 影片沒有另外設定時誰可以下載（後台「NAS 影片庫」）。 */
export type Seeing = { eyes: Eyes; g: CourseGate; edit: boolean; nasSave: DownloadWho };

/** 能不能下載：課程帶來的看那一門課的設定；直接放進來的看檔案自己設的，沒設的照全站預設（NAS 影片照「NAS 影片庫」的預設）。可以整理檔案的人都可以。 */
export function saveOf(look: Pick<Seeing, "g" | "edit" | "nasSave">, x: Item, use: Use | undefined): DownloadGate {
  if (!x.own) return look.g.download(use?.l.course ?? null, look.edit, use?.f);
  const who = x.own.save_who || (isNas(x.own.file_key) ? look.nasSave : "");
  return look.g.download(null, look.edit, who ? { save: who } : undefined);
}
/** 給畫面的樣子。打不開的不給檔案自己的縮圖（第一頁也是內容），用課程的封面。 */
export async function toFiles(c: Ctx, s: Shelf, look: Looks & Seeing, list: readonly Item[]): Promise<DepotFile[]> {
  // NAS 來的記號只給超級管理員分辨用（杜杜龍 2027-01-02）。
  const mark = !!c.viewer && isSuper(c.viewer);
  // 課程檔案的第一頁縮圖，和文件一共幾頁。
  const keys = list.flatMap((x) => (x.key ? [x.key] : []));
  type Look = { key: string; thumb_key: string | null; pages: number | null };
  const facts = new Map(
    keys.length ? (await rows<Look>(c.db, "SELECT b.key, b.thumb_key, p.pages FROM blobs b LEFT JOIN previews p ON p.hash = b.hash WHERE b.key IN (SELECT value FROM json_each(?))", JSON.stringify(keys))).map((r) => [r.key, r]) : [],
  );
  return Promise.all(
    list.map(async (x): Promise<DepotFile> => {
      const { lock, use } = look(x) ?? { lock: { why: "level" as const, text: "你目前看不到這個檔案" }, use: x.uses[0] };
      const own = lock ? null : x.own ? await thumbOf(c.env, x.own) : await rawUrl(c.env, facts.get(x.key ?? "")?.thumb_key ?? null);
      const cover = use ? (lessonPic(use.l) ?? coverOf(use.l.course.art, use.l.course.series?.art ?? null)) : null;
      const save = !lock ? saveOf(look, x, use) : null;
      const pages = x.kind === "image" || x.kind === "video" ? 0 : (facts.get(x.key ?? "")?.pages ?? 0);
      return {
        id: use?.f.id ?? x.id, from: x.own ? "own" : "course", name: use?.f.name ?? x.name, kind: x.kind, size: x.size, seconds: x.seconds, ...(pages ? { pages } : {}), pic: own ? { src: own } : cover, at: x.at, tags: [...x.tags], folder: x.folder,
        ...(use ? { lesson: { id: use.l.id, title: use.l.title, course: use.l.course.title, path: lessonPath(use.l) } } : {}),
        ...(x.url && !lock ? { link: x.url } : {}), ...(lock ? { lock } : {}), ...(save && !save.open ? { save } : {}), ...(x.own ? { level: x.own.level, ...allOf(x.own) } : {}),
        views: x.views, downloads: x.downloads, ...(look.edit && x.note ? { note: x.note } : {}), ...(look.edit && x.own && isNas(x.key) ? { film: true as const } : {}), ...(mark && isNas(x.key) ? { nas: true as const } : {}), ...(look.edit && x.own?.save_who ? { saveWho: x.own.save_who } : {}), ...(look.edit && x.auto.size ? { auto: [...x.auto] } : {}),
      };
    }),
  );
}

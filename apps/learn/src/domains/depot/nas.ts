/**
 * NAS 上的微信視頻號影片登記進「課程檔案下載」（杜杜龍 2027-01-02）。
 * NAS 的小程式（apps/nas）自己掃資料夾，把影片的資料和縮小的封面送過來；影片本身留在 NAS（media/nas.ts）。
 * 新的資料夾一開始「只有管理員」；杜杜龍打開某個資料夾以後，那裡面新的影片跟著資料夾。都不通知人。
 * 已經在的：說明、互動數跟著換；名字、標籤也跟著換，但管理員改過的名字、自己加減過的標籤不動；資料夾、誰看得到都不動。
 * NAS 上刪掉的自動下架在 nas-gone.ts；檔案放回來會再送一次，這裡把它打開。
 */
import { DEPOT, type FileOrigin, type LevelChoice, FOLDER_DEPTH, FOLDER_NAME, clip } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, hmac, newId, randomText, readBytes, sameText, sha256 } from "../../kernel/http.ts";
import { traditional } from "../../kernel/trad.ts";
import { bump } from "../../kernel/versions.ts";
import { levelIn } from "../locker/see.ts";
import { realImage } from "../media/image.ts";
import { AWAY } from "../locker/edit.ts";
import { cleanName, saveFar } from "../locker/save.ts";
import { foldersOf } from "../locker/rows.ts";
import { TAGS, TagBook, type TagRow, allTags } from "./tags.ts";

const ROOT = "微信";
/** 一次最多幾支（NAS 分批送）；一支最多貼幾個標籤（和視頻號下載的規定一樣）。 */
const [BATCH, MOST] = [20, 10];
export const refOf = (id: string): string => `nas:${id}`;

/** 每一個請求都要簽名，五分鐘內有效。簽的是時間、網址和整份內容。 */
async function signed(c: Ctx, max: number): Promise<ArrayBuffer> {
  const secret = c.env.NAS_SECRET || fail(401, "not_ready", "還沒有設定 NAS 的鑰匙");
  const at = Number(c.req.headers.get("x-nas-at"));
  const body = await readBytes(c.req, max);
  const ok = Math.abs(c.ms / 1000 - at) < 300 && sameText(await hmac(secret, `${at}\n${c.url.pathname}\n${await sha256(body)}`), c.req.headers.get("x-nas-sign") ?? "");
  return ok ? body : fail(401, "bad_signature", "簽章不正確");
}

export async function nasBody<T>(c: Ctx, max: number): Promise<T> {
  const data = await signed(c, max);
  try {
    return JSON.parse(new TextDecoder().decode(data)) as T;
  } catch {
    return fail(400, "bad_json", "內容格式不對");
  }
}

type Info = Record<string, unknown>;
/** info＝資料檔的「中文欄位」，沒有資料檔就是 null。 */
type Sent = { id?: unknown; name?: unknown; path?: unknown; bytes?: unknown; info?: Info | null; at?: unknown; seconds?: unknown; width?: unknown; height?: unknown };
export type Film = { id: string; title: string; path: string[]; bytes: number; at: string | null; seconds: number; width: number; height: number; origin: FileOrigin; tags: string[] };

const text = (v: unknown, max: number): string => (typeof v === "string" || typeof v === "number" ? [...String(v).trim()].slice(0, max).join("") : "");
const num = (v: unknown): number => Math.max(0, Math.round(Number(v) || 0));
const COUNTS = ["讚", "愛心", "收藏", "轉發", "留言", "彈幕"];
const EXTRA = ["來源", "帳號", "認證", "公眾號"];
/** 檔名開頭的「2023-05-07 10.00 」＝原發布時間（台灣時間）。 */
const STAMP = /^(\d{4}-\d{2}-\d{2})[ _](\d{2})\.(\d{2})\s*/;
/** 送來的一支 → 整理好的樣子；少了編號、檔案是空的回 null。 */
export async function filmOf(x: Sent): Promise<Film | null> {
  const t = await traditional();
  const id = text(x?.id, 64);
  const file = text(x?.name, 300).normalize("NFC").replace(/\.mp4$/i, "");
  if (!/^[\w-]+$/.test(id) || !file || !num(x.bytes)) return null;
  const info = x.info && typeof x.info === "object" ? x.info : {};
  const m = STAMP.exec(file);
  const when = Date.parse(text(x.at, 40) || (m ? `${m[1]}T${m[2]}:${m[3]}:00+08:00` : ""));
  const caption = text(info["說明文字"], 5000).split("\n").map(t).join("\n");
  const at = Number.isNaN(when) ? null : new Date(when).toISOString();
  const pairs = (keys: readonly string[]): [string, string][] => keys.flatMap((k): [string, string][] => { const v = t(text(info[k], 80)); return v && v !== "0" ? [[k, v]] : []; });
  const said = Array.isArray(info["標籤"]) ? info["標籤"].map((v) => text(v, 40)) : [...caption.matchAll(/[#＃]([^\s#＃]+)/g)].map((v) => v[1]!);
  // 前後的符號拿掉；太長的多半是沒有空格、把整句話黏在後面的，不是標籤。
  const tags = [...new Set(said.map((v) => t(v.normalize("NFKC")).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter((v) => v && [...v].length <= 20))].slice(0, MOST);
  const author = t(text(info["原作者"], 80));
  const [counts, extra] = [pairs(COUNTS), pairs(EXTRA)];
  const title = t(text(info["標題"], 300)) || t(file.replace(STAMP, "")) || "視頻號影片";
  return {
    id, title,
    path: (Array.isArray(x.path) ? x.path : []).map((v) => text(v, 200).normalize("NFC")).filter(Boolean),
    bytes: num(x.bytes), at, seconds: num(x.seconds), width: num(x.width), height: num(x.height), tags,
    origin: { url: "", title, ...(caption ? { caption } : {}), ...(author ? { author } : {}), ...(at ? { at } : {}), ...(counts.length ? { counts } : {}), ...(extra.length ? { extra } : {}) },
  };
}

/** 照 NAS 的每一層建好資料夾，回「路徑 → 資料夾編號」。最外面是「微信」；超過六層的放在第六層。 */
async function foldersFor(b: Base, paths: readonly string[][]): Promise<(path: readonly string[]) => { id: string; level: LevelChoice }> {
  const had = await foldersOf(b, DEPOT);
  const at = new Map(had.map((f) => [`${f.parent_id}/${f.name.trim().toLowerCase()}`, f.id]));
  const made: Stmt[] = [];
  const walk = (path: readonly string[], add: boolean): string => {
    let up = "";
    for (const part of [ROOT, ...path].slice(0, FOLDER_DEPTH)) {
      const name = clip(part.replace(/\s+/g, " ").trim(), FOLDER_NAME);
      const key = `${up}/${name.toLowerCase()}`;
      let id = at.get(key);
      if (!id && add) {
        at.set(key, (id = newId("lf")));
        made.push(st(b.db, "INSERT INTO locker_folders (id, owner_id, parent_id, name, slug, level, rule_json, by_id, created_at) VALUES (?, ?, ?, ?, NULL, 'private', NULL, '', ?)", id, DEPOT, up, name, b.now));
      }
      up = id ?? up;
    }
    return up;
  };
  for (const p of paths) walk(p, true);
  if (made.length) await write(b.db, made);
  const by = new Map(had.map((f) => [f.id, f]));
  return (p) => {
    const id = walk(p, false);
    const f = by.get(id);
    return { id, level: f ? levelIn(f) : { level: "private" } };
  };
}

const low = (s: string): string => s.normalize("NFKC").trim().toLowerCase();
/**
 * #標籤 → 標籤編號：先對品牌（「紐崔萊 Nutrilite」的中文或英文一樣就算），再對分類，都沒有才新增分類。
 * 後台合併過的分類會走到現在的那一個；全站刪掉的不會又跑回來。
 */
async function tagsFor(b: Base, names: readonly string[]): Promise<(name: string) => number | undefined> {
  const book = await allTags(b);
  const brand = new Map(book.list.filter((t) => t.kind === "brand").flatMap((t) => [t.name, t.name.replace(/[^\p{Script=Han}]+/gu, ""), t.name.replace(/\p{Script=Han}+/gu, "")].filter((n) => n.trim()).map((n): [string, number] => [low(n), t.no])));
  const cats = (list: readonly TagRow[]) => new Map(list.filter((r) => r.kind === "cat").map((r): [string, number] => [low(r.ref), r.no]));
  const read = (): Promise<TagRow[]> => rows<TagRow>(b.db, TAGS);
  let list = await read();
  let cat = cats(list);
  const want = [...new Map(names.filter((n) => !brand.has(low(n)) && !cat.has(low(n))).map((n) => [low(n), n])).values()];
  if (want.length) {
    await write(b.db, [st(b.db, "INSERT OR IGNORE INTO depot_tags (kind, ref, created_at) SELECT 'cat', value, ? FROM json_each(?)", b.now, JSON.stringify(want))]);
    list = await read();
    cat = cats(list);
  }
  const now = new TagBook(await b.catalog(), list);
  return (n) => now.at(brand.get(low(n)) ?? cat.get(low(n)) ?? -1)?.no;
}

type Had = { id: string; src_ref: string; name: string; body: string | null; tags_json: string | null; origin_json: string | null; thumb_key: string | null; deleted_at: string | null; deleted_by: string | null };
const tagsIn = (h: Had): string[] => parse<string[]>(h.tags_json, []);
const nameOf = (title: string): string => cleanName(`${clip(title, 100)}.mp4`);
/**
 * 登記過的再送一次：和「NAS 上次送的」比，才分得出是 NAS 改的還是管理員改的。
 * 名字和上次送的一樣＝沒人改過，跟著換；標籤只加 NAS 新加的、拿掉 NAS 拿掉的。seen＝短影音看得到的東西變了。
 */
function renew(c: Ctx, x: Film, h: Had, tag: (name: string) => number | undefined): { stmts: Stmt[]; seen: boolean } {
  const last = parse<FileOrigin | null>(h.origin_json, null)?.title;
  const name = last && h.name === nameOf(last) ? nameOf(x.title) : h.name;
  const body = [x.origin.caption, x.origin.author].filter(Boolean).join("\n").slice(0, 20_000);
  const nos = (list: readonly string[]) => new Set(list.flatMap((n) => tag(n) ?? []));
  const [now, was, root] = [nos(x.tags), nos(tagsIn(h)), tag(ROOT)];
  const [add, drop] = [[...now].filter((n) => !was.has(n)), [...was].filter((n) => !now.has(n) && n !== root)];
  const back = h.deleted_by === AWAY;
  return {
    seen: back || name !== h.name || body !== (h.body ?? "") || add.length + drop.length > 0,
    stmts: [
      st(c.db, `UPDATE locker_files SET bytes = ?, bytes_in = ?, seconds = ?, width = ?, height = ?, origin_json = ?, name = ?, body = ?, tags_json = ?, updated_at = ?${back ? ", deleted_at = NULL, deleted_by = NULL" : ""} WHERE id = ?`, x.bytes, x.bytes, x.seconds, x.width, x.height, JSON.stringify(x.origin), name, body, x.tags.length ? JSON.stringify(x.tags) : null, c.now, h.id),
      ...(add.length ? [st(c.db, "INSERT OR IGNORE INTO depot_file_tags (file_id, tag_no) SELECT ?, value FROM json_each(?)", h.id, JSON.stringify(add))] : []),
      ...(drop.length ? [st(c.db, "DELETE FROM depot_file_tags WHERE file_id = ? AND tag_no IN (SELECT value FROM json_each(?))", h.id, JSON.stringify(drop))] : []),
    ],
  };
}

/** POST /depot/nas { items }：登記一批；回哪幾支還沒有封面，NAS 接著送。 */
export async function nasFilms(c: Ctx): Promise<{ added: number; same: number; bad: number; cover: string[] }> {
  const b = await nasBody<{ items?: Sent[] }>(c, 2_000_000);
  const sent = Array.isArray(b.items) ? b.items.slice(0, BATCH) : [];
  const films = new Map((await Promise.all(sent.map(filmOf))).flatMap((x) => (x ? [[x.id, x] as const] : [])));
  const list = [...films.values()];
  if (!list.length) return { added: 0, same: 0, bad: sent.length, cover: [] };
  const had = new Map((await rows<Had>(
    c.db, "SELECT id, src_ref, name, body, tags_json, origin_json, thumb_key, deleted_at, deleted_by FROM locker_files WHERE owner_id = ? AND src_ref IN (SELECT value FROM json_each(?))", DEPOT, JSON.stringify(list.map((x) => refOf(x.id))),
  )).map((r) => [r.src_ref, r]));
  const fresh = list.filter((x) => !had.has(refOf(x.id)));
  const old = list.flatMap((x) => { const h = had.get(refOf(x.id)); return h ? [{ x, h }] : []; });
  const named = [...fresh.flatMap((x) => x.tags), ...old.filter(({ x, h }) => tagsIn(h).join() !== x.tags.join()).flatMap(({ x }) => x.tags)];
  const [folder, tag] = await Promise.all([foldersFor(c, fresh.map((x) => x.path)), tagsFor(c, fresh.length ? [ROOT, ...named] : named)]);
  let open = false;
  for (const x of fresh) {
    const to = folder(x.path);
    open ||= to.level.level !== "private";
    const r = await saveFar(c, {
      owner: DEPOT, ref: refOf(x.id), folder: to.id, level: to.level, key: `nas/${x.id}.mp4`, name: nameOf(x.title), mime: "video/mp4", bytes: x.bytes, seconds: x.seconds, width: x.width, height: x.height, at: x.at, origin: x.origin, tags: x.tags,
    });
    const nos = [...new Set([ROOT, ...x.tags].flatMap((n) => tag(n) ?? []))];
    await write(c.db, [st(c.db, "INSERT OR IGNORE INTO depot_file_tags (file_id, tag_no) SELECT ?, value FROM json_each(?)", r.id, JSON.stringify(nos))]);
  }
  const again = old.map(({ x, h }) => renew(c, x, h, tag));
  open ||= again.some((r) => r.seen);
  if (again.length || open) await write(c.db, [...again.flatMap((r) => r.stmts), open && bump(c.db, "reels")]);
  return { added: fresh.length, same: old.length, bad: sent.length - list.length, cover: list.filter((x) => { const h = had.get(refOf(x.id)); return !h || (!h.thumb_key && !h.deleted_at); }).map((x) => x.id) };
}

/** PUT /depot/nas/:id/cover：同名的封面圖，NAS 已經縮小好（不用雲端的圖片服務，不花錢）。有封面的不換。 */
export async function nasCover(c: Ctx): Promise<{ ok: true }> {
  const data = await signed(c, 600_000);
  const r = await row<{ id: string; thumb_key: string | null }>(c.db, "SELECT id, thumb_key FROM locker_files WHERE owner_id = ? AND src_ref = ?", DEPOT, refOf(c.params["id"]!));
  if (!r) return fail(404, "not_found", "這支影片還沒有登記");
  if (r.thumb_key) return { ok: true };
  if (realImage(new Uint8Array(data)) !== "jpeg") return fail(400, "bad_image", "封面要是 JPG");
  const key = `locker/${DEPOT}/${r.id}-${randomText(6)}.t.jpg`;
  await c.env.MEDIA.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  if (!(await run(c.db, "UPDATE locker_files SET thumb_key = ? WHERE id = ? AND thumb_key IS NULL", key, r.id))) await c.env.MEDIA.delete(key);
  return { ok: true };
}

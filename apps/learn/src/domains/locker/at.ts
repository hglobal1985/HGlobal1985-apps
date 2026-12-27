/** 雲端檔案的網址是誰的、哪一個檔案；分享出去的預覽卡長什麼樣子。新的、以前分享出去的都認得。 */
import { type At, DEPOT, DEPOT_NAME, MEMBER_CODE, NOWHERE } from "../../shared.ts";
import { type AtHook, type CardHook, pickOwner } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { missed, triedOut } from "../../kernel/tries.ts";
import { peer1 } from "../chat/people.ts";
import { movedFile } from "../depot/at.ts";
import { ogImage } from "../share/cards.ts";
import { fileByCode, isCode } from "./codes.ts";
import { type FileRow, type FolderRow, filesOf, folderSlug, foldersOf, refOf, thumbOf } from "./rows.ts";

/** 會員編號後面接這個字＝他的整櫃（大小寫都認）。 */
export const WORD = "LINE";
const OLD_ROOT = /^(line|line儲存櫃)$/i;
const isRoot = (s: string | undefined): boolean => s?.toLowerCase() === WORD.toLowerCase();

/** rest：空的＝整櫃、d/資料夾、f/檔案、w/還在存的 LINE 訊息。 */
const owned = (id: string, rest: string, first: string[], to: string | null = null): At => ({ ...NOWHERE, kind: "locker", id, to, first, ...(rest ? { rest } : {}) });
/** 網址後面幾段是資料夾：一層一層往下找；找不到的（改過名字、刪掉了）停在上一層；full＝每一層都要找得到。 */
export function folderAt(all: readonly FolderRow[], path: readonly string[], full = false): FolderRow | null {
  const low = (s: string) => s.trim().toLowerCase();
  let at: FolderRow | null = null;
  for (const name of path) {
    const next: FolderRow | undefined = all.find((f) => f.parent_id === (at?.id ?? "") && (low(folderSlug(f)) === low(name) || low(f.name) === low(name)));
    if (!next) return full ? null : at;
    at = next;
  }
  return at;
}
async function whole(c: Ctx, id: string, path: readonly string[], to: string | null = null): Promise<At> {
  const f = path.length ? folderAt(await foldersOf(c, id), path) : null;
  return owned(id, f ? `d/${f.id}` : "", [`/locker/of/${id}`], to);
}
/** 新的網址：/TW1234567/LINE/資料夾。名冊剛好沒回答時先不換網址。 */
async function moved(c: Ctx, id: string, path: readonly string[]): Promise<At> {
  const code = (await c.roster.card(id).catch(() => null))?.code;
  return whole(c, id, path, code ? `/${[code, WORD, ...path].map(encodeURIComponent).join("/")}` : null);
}
const single = (owner: string, file: string): At => owned(owner, `f/${file}`, [`/locker/files/${file}`]);

export const lockerAt: AtHook = async (c, parts, owners) => {
  const [a, b, ...more] = parts as [string, string | undefined, ...string[]];
  if (MEMBER_CODE.test(a) && b) {
    if (!owners.length) return null;
    // -1、-2 換過人的：先看現在這一位有沒有這個資料夾，沒有再看另一位；都沒有就打開這一位的
    if (isRoot(b) && owners.length > 1 && /-[1-9]$/.test(a)) {
      for (const id of more.length ? owners : []) if (folderAt(await foldersOf(c, id), more, true)) return whole(c, id, more);
      return whole(c, owners[0]!, more);
    }
    if (isRoot(b)) return owners.length > 1 ? pickOwner(c, owners, parts.slice(1)) : whole(c, owners[0]!, more);
    if (more.length || !isCode(b.toLowerCase())) return null;
    // 夫妻共用編號：看這個分享編號是誰的檔案；兩位剛好都有這一號才請他選。
    const [found, stop] = await Promise.all([Promise.all(owners.map(async (id) => ({ id, hit: await fileByCode(c, id, b) }))), triedOut(c, "f")]);
    const hits = found.filter((x) => x.hit);
    // 編號只有幾個字：一直亂猜的先停一下，不然「有連結的人」才能看的檔案會被一個一個試出來。
    if (stop || (!hits.length && (await missed(c, "f")))) return fail(429, "too_many", "打不開的檔案網址試太多次了，請 10 分鐘後再試");
    if (hits.length > 1) return pickOwner(c, hits.map((x) => x.id), parts.slice(1));
    const x = hits[0];
    if (!x) return null;
    return "file" in x.hit! ? single(x.id, x.hit.file) : owned(x.id, `w/${x.hit!.message}`, [`/locker/wait/${x.hit!.message}`]);
  }
  if (a.toLowerCase() === "f" && b) {
    const msg = /^L(\d{5,30})$/.exec(b)?.[1];
    const r = await row<{ id: string; owner_id: string }>(c.db, msg ? "SELECT id, owner_id FROM locker_files WHERE src_ref = ? AND deleted_at IS NULL LIMIT 1" : "SELECT id, owner_id FROM locker_files WHERE id = ? AND deleted_at IS NULL", msg ?? b);
    if (r) return single(r.owner_id, r.id);
    if (msg) return owned("", `w/${msg}`, [`/locker/wait/${msg}`]);
    // 以前檔案庫的檔案：現在在課程裡。
    const to = await movedFile(c, b);
    return to ? { ...NOWHERE, kind: "locker", to } : null;
  }
  // 很早以前的網址：/locker/會員、/finder（現在的 /album）/Line儲存櫃/名字/資料夾。
  if (a.toLowerCase() === "locker" && b) return MEMBER_CODE.test(b) ? { ...NOWHERE, kind: "locker", to: `/${[b, WORD, ...more].map(encodeURIComponent).join("/")}` } : moved(c, b, more);
  if (a.toLowerCase() === "album" && b && OLD_ROOT.test(b)) {
    const name = more[0];
    if (!name) return { ...NOWHERE, kind: "locker", to: "/channel" };
    const id = (await row<{ id: string }>(c.db, "SELECT member_id AS id FROM lockers WHERE slug = ?", name))?.id ?? (MEMBER_CODE.test(name) ? (await c.roster.byCode(name)).members[0] : undefined);
    return id ? moved(c, id, more.slice(1)) : null;
  }
  return null;
};

/** 任何人拿到網址都看得到的，才可以把檔名、圖片寫進預覽卡（LINE 群組裡每個人都看得到那張卡）。 */
const openCard = (r: Pick<FileRow, "level" | "pending">): boolean => r.level === "public" || r.level === "link";
/** LINE 讀不懂 WebP、AVIF：縮圖都是 JPG；沒有縮圖的照片，原檔剛好是 JPG、PNG 才用。 */
const cardPic = async (c: Ctx, r: FileRow): Promise<string | null> => (r.thumb || refOf(r) || /jpe?g|png/i.test(r.mime) ? thumbOf(c.env, r) : null);

export const lockerCard: CardHook = async (c, page) => {
  const at = page.at?.kind === "locker" ? page.at : page.parts[0]?.toLowerCase() === "f" ? await lockerAt(c, page.parts, [], page.q) : null;
  if (!at || at.kind !== "locker" || !at.id) return null;
  const who = (await peer1(c, at.id)).name;
  const file = at.rest?.startsWith("f/") ? (await filesOf(c, [at.rest.slice(2)]))[0] : undefined;
  if (file && openCard(file)) return { title: file.name.replace(/\.txt$/i, ""), description: `${at.id === DEPOT ? DEPOT_NAME : `${who}的頻道`} | 寰宇行動大學 🎓`, image: await cardPic(c, file) };
  // 整櫃、或不能說是什麼檔案：只寫是誰的頻道，圖用他上台的照片（不用大頭照：可能是 Google 帳號原本的）。
  const photos = ((await c.catalog()).speakers.get(at.id) ?? []).flatMap((p) => p.photos);
  const pic = photos[Math.floor(Math.random() * photos.length)];
  return { title: `${who} | 寰宇大學🎓`, image: pic ? ogImage(pic.key, pic.ver) : null };
};

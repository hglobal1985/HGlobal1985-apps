/** 相簿的頁面：首頁、一類、一個資料夾、搜尋、照片資訊。 */
import type { CardHook } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, st } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import type { TileSource } from "../../kernel/tiles.ts";
import { ALBUM_FLAT, ALBUM_GROUPS, type AlbumHome, type AlbumPage, type AlbumSearch, type AlbumShot, type ShotInfo, albumSorts, canPage, norm, twDay, wordsOf } from "../../shared.ts";
import { ogImage } from "../share/cards.ts";
import { dayOfPhoto } from "./photos.ts";
import { type Folder, type Shot, findShot, folderOf, groupsOf, myFolders, publicFolders, resolve, shotOf, sorted } from "./book.ts";

const LATEST = 24;
/** GET /albums */
export async function albumHome(c: Ctx): Promise<AlbumHome> {
  const mine = await myFolders(c);
  const latest = mine
    .filter((f) => f.group !== "person" && f.group !== "series")
    .flatMap((f) => f.shots.map((s) => ({ f, s })))
    .sort((a, b) => b.s.at.localeCompare(a.s.at))
    .slice(0, LATEST)
    .map(({ f, s }) => shotOf(f, s));
  return { groups: await groupsOf(c, mine), latest };
}
const PAGE = 60;
/** GET /albums/at?path=edm/示範中心/照片編號&sort=&after= */
export async function albumAt(c: Ctx): Promise<AlbumPage> {
  const mine = await myFolders(c);
  const at = resolve(mine, c.q("path") ?? "") ?? notFound("這本相簿");
  const group = (await groupsOf(c, mine)).find((g) => g.key === at.group) ?? notFound("這本相簿");
  const inside = mine.filter((f) => f.group === at.group);
  const flat = !at.f && ALBUM_FLAT.has(at.group);
  const sorts = albumSorts(at.group);
  const sort = sorts.find((s) => s === c.q("sort")) ?? sorts[0]!;
  const all = sorted((at.f ? [at.f] : flat ? inside : []).flatMap((f) => f.shots.map((s) => ({ f, s, on: s.on, at: s.at }))), sort);
  const from = c.qn("after", 0, 0, all.length);
  // 網址指到某一張：這一段一定要包含它，打開才看得到。
  const to = from + Math.max(PAGE, from || !at.s ? 0 : all.findIndex((x) => x.s.id === at.s!.id) + 12);
  return {
    group,
    folders: at.f || flat ? [] : inside.map(folderOf).sort((a, b) => b.count - a.count),
    folder: at.f ? folderOf(at.f) : null,
    items: all.slice(from, to).map((x) => shotOf(x.f, x.s)),
    open: at.s?.id ?? null,
    next: to < all.length ? String(to) : null,
  };
}

/** 搜尋的字：「2026年5月」「5/12」也找得到活動日期。 */
function dayWords(q: string): RegExp | null {
  const m = /^(?:(20\d\d)[年/\-.]?)?\s*(\d{1,2})(?:月|[/\-.](\d{1,2})日?|月(\d{1,2})日?)?$/.exec(q.trim());
  if (!m || (!m[1] && !/[月/\-.]/.test(q))) return null;
  const two = (x: string) => x.padStart(2, "0");
  const day = m[3] ?? m[4];
  return new RegExp(`^${m[1] ?? "\\d{4}"}-${two(m[2]!)}${day ? `-${two(day)}` : ""}`);
}
const MOST = 200;
/** GET /albums/search?q=&in=edm/示範中心：資料夾名稱、圖上的字、看圖說的場面、活動日期；in＝只找這一類、這一本。 */
export async function albumSearch(c: Ctx): Promise<AlbumSearch> {
  const q = (c.q("q") ?? "").slice(0, 60);
  const words = wordsOf(q);
  if (!words.length) return { folders: [], items: [], more: false };
  const day = dayWords(q);
  const all = await myFolders(c);
  const at = c.q("in") ? resolve(all, c.q("in")!) : null;
  const mine = at ? all.filter((f) => (at.f ? f === at.f : f.group === at.group)) : all;
  const has = (text: string) => words.every((w) => text.includes(w));
  const hits: { f: Folder; s: Shot; at: number }[] = [];
  for (const f of mine) {
    const name = norm(`${f.title} ${f.sub}`);
    for (const s of f.shots) {
      const own = has(norm(`${s.note} ${s.text}`));
      if ((day && [s.on, s.row?.happened_on].some((d) => d && day.test(d))) || own || has(`${name} ${norm(`${s.note} ${s.text}`)}`)) hits.push({ f, s, at: own || day ? 0 : 1 });
    }
  }
  hits.sort((a, b) => a.at - b.at || (b.s.on ?? "").localeCompare(a.s.on ?? "") || b.s.at.localeCompare(a.s.at));
  return { folders: mine.filter((f) => has(norm(`${f.title} ${f.sub}`))).slice(0, 12).map(folderOf), items: hits.slice(0, MOST).map(({ f, s }) => shotOf(f, s)), more: hits.length > MOST };
}

const kb = (n: number): string => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** GET /photos/:id */
export async function shotInfo(c: Ctx): Promise<ShotInfo> {
  const id = c.params.id!;
  const hit = findShot(await myFolders(c), id) ?? notFound("這張照片");
  const r = hit.s.row;
  const boss = canPage(c.viewer, "albums");
  const [[p], [t], [n], [me]] = await many<[{ bytes: number; info_json: string; by_id: string }, { text: string; fields_json: string | null; scene: string }, { views: number; likes: number }, { y: number }]>(
    c.db,
    st(c.db, "SELECT bytes, info_json, by_id FROM photos WHERE id = ?", id),
    st(c.db, "SELECT text, fields_json, scene FROM image_texts WHERE image = ?", r?.file_key ?? ""),
    st(c.db, "SELECT views, likes + guest_likes AS likes FROM counts WHERE kind = 'photo' AND target_id = ?", id),
    st(c.db, "SELECT 1 AS y FROM likes WHERE kind = 'photo' AND target_id = ? AND member_id = ?", id, c.viewer?.id ?? ""),
  );
  const x = parse<Record<string, string | number>>(p?.info_json ?? null, {});
  const lines: [string, string][] = [["類別", ALBUM_GROUPS[hit.f.group]]];
  const line = (label: string, v: unknown) => void (v && lines.push([label, String(v)]));
  // 照片：拍攝、上傳那一天下面本來就有，只寫自己填的、圖上寫的。
  const by = r && dayOfPhoto(r).by;
  line(by === "set" ? "日期" : "活動日期", hit.s.on && hit.f.group !== "schedule" && by !== "exif" && by !== "upload" ? hit.s.on.replaceAll("-", "/") : "");
  if (by === "exif") line("活動日期", r!.happened_on?.replaceAll("-", "/"));
  line("拍攝時間", x.taken);
  line("存檔時間", x.saved);
  line("相機", [x.make, x.model].filter(Boolean).join(" "));
  line("鏡頭", x.lens);
  line("拍攝設定", [x.f, x.speed, x.iso ? `ISO ${x.iso}` : "", x.mm].filter(Boolean).join("・"));
  line("尺寸", r?.width ? `${r.width} × ${r.height}` : "");
  line("大小", p?.bytes ? kb(p.bytes) : "");
  line("檔名", x.name);
  line("上傳時間", hit.s.at ? twDay(Date.parse(hit.s.at)).replaceAll("-", "/") : "");
  if (boss) {
    line("誰傳的", p?.by_id ? ((await c.roster.card(p.by_id).catch(() => null))?.name ?? "") : "");
    line("拍攝地點", x.lat !== undefined && x.lng !== undefined ? `${x.lat}, ${x.lng}` : "");
  }
  return { id, from: hit.f.from, lines, text: t?.text ?? "", fields: parse<[string, string][]>(t?.fields_json ?? null, []), scene: t?.scene ?? "", views: n?.views ?? 0, likes: n?.likes ?? 0, liked: !!me };
}
/** 有沒有這張照片、他看不看得到（按讚、點閱用）。 */
export const shotExists = async (c: Ctx, id: string): Promise<boolean> => !!findShot(await myFolders(c), id);

const shotTile = (x: AlbumShot) => ({ kind: "photo" as const, id: x.id, path: x.path, title: x.title, sub: ["照片", x.on?.replaceAll("-", "/")].filter(Boolean).join("・"), pic: x.pic, tint: "", on: x.on, seconds: x.seconds, gate: null });
export const albumTiles: TileSource = {
  photo: async (c, refs) => {
    const mine = await myFolders(c);
    return refs.flatMap((r) => {
      const hit = findShot(mine, r.id);
      return hit ? [shotTile(shotOf(hit.f, hit.s))] : [];
    });
  },
};

/** /album/… 分享出去的預覽卡：只有任何人都看得到的那幾類才放圖。 */
export const albumCard: CardHook = async (c, { path }) => {
  if (!path.startsWith("/album/")) return null;
  let rest = path.slice(7);
  try {
    rest = decodeURIComponent(rest);
  } catch {
    /* 網址壞掉就用原樣 */
  }
  const at = resolve(await publicFolders(c), rest);
  if (!at) return null;
  const name = at.f ? at.f.title : ((await c.settings("album")).groups.find((g) => g.key === at.group)?.title ?? "相簿");
  const shot = at.s ?? (at.f && sorted(at.f.shots)[0]);
  const key = shot && (new URL(shot.pic.src, "https://x").searchParams.get("k") ?? "");
  return { name: [name, at.s?.note].filter(Boolean).join("・"), ...(at.f && !at.s ? { description: `${at.f.shots.length} 張照片` } : {}), image: key ? ogImage(key, 0) : null };
};

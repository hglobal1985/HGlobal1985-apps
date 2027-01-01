/**
 * 前台送來的修改，一項一項整理成正確的型別：多的欄位丟掉、頭尾空白拿掉、重複的合併。
 * 只整理這次改到的，資料庫裡原本的舊資料不順便動（不然會變成「他改了沒改過的東西」）。
 */
import {
  type BlockDoc, type CourseFields, type DownloadWho, type Edits, type FileDoc, type HostDoc, type LessonDoc, LIMITS, type PersonDoc, type RectDoc, SITES, SUMMARY_TITLE, blankBlock, blankCourse, blankLesson, clip, googleFile, httpsUrl, isDownloadWho, isFileKind, isStudioId, kindOfFile, kindOfLink, newSeries, readNewSeries, readPath, splitList, uniq,
} from "../../shared.ts";
import { fail } from "../../kernel/http.ts";

const line = (v: unknown, max = 1000): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\s]+/g, " ").trim().slice(0, max) : "");
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[^\S\n]+$/gm, "").trim().slice(0, max) : "");
const who = (v: unknown): DownloadWho => (isDownloadWho(v) ? v : "");
/** 檔案自己另外設的資格：沒有設就不寫這一欄。 */
const own = (f: Record<string, unknown>): Pick<FileDoc, "look" | "save"> => ({ ...(who(f.look) ? { look: who(f.look) } : {}), ...(who(f.save) ? { save: who(f.save) } : {}) });
const flag = (v: unknown): boolean => v === true;
const orNull = (s: string): string | null => s || null;
const day = (v: unknown): string | null => orNull(line(v, 10));
const code = (v: unknown, max = 64): string => (typeof v === "string" && /^[\w:.-]*$/.test(v) ? v.slice(0, max) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, lo: number, hi: number, digits = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Number(Math.min(hi, Math.max(lo, n)).toFixed(digits)) : lo;
};
/** 秒數存到毫秒：封面可以停在某一格。 */
const sec = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(Number(v).toFixed(3)));
const oneOf = <T extends string>(v: unknown, ok: readonly T[], def: T): T => (ok.includes(v as T) ? (v as T) : def);
/** 圖片鑰匙只收公開圖的格式（edm/…、cover/…）；是不是真的有這張圖，讀圖時自然知道。 */
export const image = (v: unknown): string | null => (typeof v === "string" && /^[a-z]{3,10}\/[\w./-]{4,180}$/.test(v) && !v.includes("..") ? v : null);
/** 分類：可以用頓號、逗號、換行分開打；「一般」不算分類。 */
export const cleanCats = (v: unknown): string[] => uniq((Array.isArray(v) ? v : [v]).flatMap((x) => (typeof x === "string" ? splitList(x) : [])).filter((x) => x !== "一般"));
const ids = (v: unknown): string[] => uniq(list(v).map((x) => code(x)).filter(Boolean));

const hosts = (v: unknown): HostDoc[] => {
  const seen = new Set<string>();
  return list(v).map((x) => ({ unit: orNull(code(obj(x).unit)), name: line(obj(x).name, 60) })).filter((h) => (h.unit || h.name) && !seen.has(h.unit ?? h.name) && seen.add(h.unit ?? h.name));
};
const rect = (v: unknown): RectDoc | null => {
  const r = obj(v);
  return v && ["x", "y", "w"].every((k) => Number.isFinite(Number(r[k]))) ? { x: num(r.x, 0, 1, 4), y: num(r.y, 0, 1, 4), w: num(r.w, 0.05, 1, 4) } : null;
};
const COURSE: { [K in keyof CourseFields]: (v: unknown) => CourseFields[K] } = {
  kind: (v) => oneOf(v, ["course", "list"], "course"),
  head: (v) => oneOf(v, ["courses", "amway", "brands"], "courses"),
  status: (v) => oneOf(v, ["draft", "published", "archived"], "published"),
  title: (v) => line(v), about: (v) => text(v, 20_000), cats: cleanCats, brands: ids,
  // 還沒建立的新系列（new:網址/名稱）原樣留著，按下發布才建立。
  series: (v) => ((n) => (n ? newSeries(n.name, n.slug) : code(v)))(typeof v === "string" ? readNewSeries(v) : null), seriesHidden: flag, inherit: (v) => v !== false, inDepot: flag, ownFiles: flag, look: who, download: (v) => (isDownloadWho(v) ? v : ""), downloadEnrolled: flag,
  listType: (v) => oneOf(v, ["mixed", "shorts", "theme"], "mixed"),
  hosts, guidance: (v) => line(v, 60),
  scope: (v) => oneOf(v, ["all", "members", "hglobal", "center", "link_login", "link_guest"], "all"),
  minRank: (v) => code(v) || "none", presidentOk: flag, inviteOnly: flag, enrollOn: flag, codeOn: flag, inviteCode: (v) => line(v),
  price: (v) => Math.round(num(v, 0, 1e9)), priceTba: flag,
  early: (v) => (v ? { price: Math.round(num(obj(v).price, 0, 1e9)), until: line(obj(v).until, 10) } : null),
  diamondFree: flag, payNote: (v) => text(v, 5000),
  starts: day, ends: day, location: (v) => line(v), noLocation: flag, online: flag, chapterCovers: flag, blockPhotos: flag, showDates: flag,
  sheetStrip: (v) => line(v, LIMITS.strip), tint: (v) => code(v, 20) || "sage",
  url: (v) => line(v, 60).toLowerCase(),
  edm: image, cover: image, posters: (v) => uniq(list(v).map(image).filter((k): k is string => !!k)).slice(0, LIMITS.posters), rect, viewY: (v) => num(v, 0, 1, 4),
};
const BLOCK: { [K in Exclude<keyof BlockDoc, "id">]: (v: unknown) => BlockDoc[K] } = {
  // 區塊名稱可以換行（封面文字用），可以空白（＝不顯示標題）。
  title: (v) => text(v, 1000), inSheet: (v) => v !== false, cats: cleanCats, brands: ids, link: (v) => orNull(code(v)), cover: image, poster: image,
};
const person = (v: unknown): PersonDoc => {
  const p = obj(v);
  const member = code(p.member);
  return { id: code(p.id), name: line(p.name), role: p.role === "host" ? "host" : "speaker", rank: code(p.rank), title: line(p.title), face: flag(p.face), ...(member ? { member } : {}) };
};
/** 檔案的種類、連結的種類由伺服器看名字和網址決定，不相信前台。 */
function file(v: unknown): FileDoc {
  const f = obj(v);
  const id = code(f.id);
  const main = f.main !== false;
  if (f.kind === "link") {
    const u = httpsUrl(f.url) ?? fail(400, "bad_url", "連結要是 https:// 開頭的網址");
    return { id, main, name: line(f.name, 200), kind: "link", type: u.origin === SITES.learn && isFileKind(f.type) ? f.type : kindOfLink(u, line(f.name, 200), f.type), key: null, hash: null, url: u.toString(), size: 0, mime: "", ...own(f) };
  }
  const name = line(f.name, 200);
  const { kind, mime } = kindOfFile(name, line(f.mime, 100));
  return { id, main, name, kind: "file", type: kind, key: orNull(typeof f.key === "string" ? f.key.slice(0, 300) : ""), hash: orNull(code(f.hash)), url: typeof f.url === "string" && googleFile(f.url) ? f.url.slice(0, 500) : null, size: num(f.size, 0, 1e13), mime, ...own(f) };
}
const LESSON: { [K in Exclude<keyof LessonDoc, "id" | "sys">]: (v: unknown) => LessonDoc[K] } = {
  title: (v) => line(v),
  media: (v) => (typeof v === "string" && /^(yt|mux|gj|r2):[\w./-]{1,300}$/.test(v) ? v : null),
  start: (v) => sec(v) || null, end: sec, minutes: (v) => Math.round(num(v, 0, 6000)), on: day,
  fullMark: flag, asFile: flag, isLead: flag, isTopic: flag, isSummary: flag, short: (v) => (typeof v === "boolean" ? v : null), openNew: (v) => (typeof v === "boolean" ? v : null),
  cover: image, thumbSec: sec, people: (v) => list(v).map(person), files: (v) => list(v).map(file), save: (v) => (isDownloadWho(v) ? v : ""),
};
const pickAll = <T extends object>(map: object, blank: T, v: unknown): T => {
  const src = obj(v);
  const out = { ...blank } as Record<string, unknown>;
  for (const [k, clean] of Object.entries(map)) if (k in src) out[k] = (clean as (x: unknown) => unknown)(src[k]);
  return out as T;
};
/** 總結沒寫標題就叫「總結」。 */
const named = (l: LessonDoc): LessonDoc => (l.isSummary && !l.title ? { ...l, title: SUMMARY_TITLE } : l);
export const cleanLesson = (id: string, v: unknown): LessonDoc => named(pickAll(LESSON, blankLesson(id), v));
export const cleanBlock = (id: string, v: unknown): BlockDoc => pickAll(BLOCK, blankBlock(id), v);
export const cleanCourse = (v: unknown): CourseFields => pickAll(COURSE, blankCourse(), v);

/** 前台送來的 Edits。was（原本是什麼）只拿來比對，不整理；看不懂的路徑直接擋下。 */
export function cleanEdits(v: unknown): Edits {
  const out: Edits = {};
  const list = Object.entries(obj(v));
  if (list.length > 20_000) return fail(413, "too_big", "一次改太多了，請分幾次發布");
  for (const [path, pair] of list) {
    const p = readPath(path);
    if (!p || !Array.isArray(pair) || pair.length !== 2) return fail(400, "bad_input", `看不懂的修改：${clip(path, 40)}`);
    const [was, now] = pair as [unknown, unknown];
    let next: unknown;
    if (p.on === "order") next = uniq((Array.isArray(now) ? now : []).filter((x): x is string => typeof x === "string" && /^#?[\w-]{1,64}$/.test(x)));
    else if (p.on !== "course" && !p.field) {
      if (now && was) return fail(400, "bad_input", "看不懂的修改");
      if (now && !isStudioId(p.on === "block" ? "b" : "l", p.id)) return fail(400, "bad_input", "新的區塊或教材編號不正確");
      next = now ? (p.on === "block" ? cleanBlock(p.id, now) : cleanLesson(p.id, now)) : null;
    } else {
      const clean = (p.on === "course" ? COURSE : p.on === "block" ? BLOCK : LESSON)[p.field as never] as ((x: unknown) => unknown) | undefined;
      if (!clean) return fail(400, "bad_input", `沒有這個欄位：${p.field}`);
      next = clean(now);
    }
    out[path] = [was, next];
  }
  return out;
}

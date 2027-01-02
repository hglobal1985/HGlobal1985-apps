/** 簽名、只讀一段、掃資料夾：沒有用到任何外面的套件。 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, join, relative, sep } from "node:path";

/** 這支小程式的版次：改了要重新安裝才生效的，就加一；packages/shared/src/nas.ts 的 NAS_VER 要一樣，後台才看得出 NAS 上跑的是不是舊的。 */
export const VER = 3;
/** 認得的影片檔；其他格式一律略過。和 packages/shared/src/nas.ts 的 VIDEO_EXT 一樣。 */
const VIDEO = /\.(mp4|m4v|mov)$/i;

export const hmac = (key, text) => createHmac("sha256", key).update(text).digest("hex");
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** 影片網址對不對、過期了沒。簽名的內容和 apps/learn/src/domains/media/nas.ts 一樣，兩邊要一起改。 */
export function allowed(key, url, now = Date.now()) {
  const q = (k) => url.searchParams.get(k) ?? "";
  const until = Number(q("e"));
  if (!key || !Number.isInteger(until) || until < now / 1000) return false;
  return same(hmac(key, `${url.pathname}\n${q("e")}\n${q("d")}\n${q("n")}`), q("s"));
}
/** 播放器一次只要一段：bytes=5-、bytes=5-9、bytes=-500；看不懂的給整個檔，超出去的回 "bad"。 */
export function rangeOf(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return from >= size || to < from ? "bad" : { from, to };
}

/** 放在影片資料夾最外層；裡面的不算影片。 */
export const TRASH = "垃圾桶";
/** 從最外層往下，每一層都看；隱藏的、還沒同步完的暫存檔不看。讀不到最外層就丟錯誤，不可以當成「全部不見了」。 */
async function walk(dir, out = [], top = true) {
  let list;
  try {
    list = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (top) throw e;
    return out;
  }
  for (const x of list) {
    if (/^[.#@]/.test(x.name) || (top && x.name.normalize("NFC") === TRASH)) continue;
    const at = join(dir, x.name);
    if (x.isDirectory()) await walk(at, out, false);
    else if (x.isFile()) out.push(at);
  }
  return out;
}
const bare = (p) => p.replace(/\.[^.]+$/, "");
/** 資料檔：格式壞了、還沒同步完就當作沒有。 */
async function readInfo(file) {
  try {
    return JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}
/**
 * 一支影片＝同一個資料夾裡同名的三個檔案：影片.mp4、影片-cover.jpg、影片.json。
 * 編號用資料檔裡的影片編號（搬資料夾也不會變）；沒有資料檔的用位置算一個。同一個編號出現兩次只留第一個。
 * old＝上次掃到的：大小和時間都沒變的不用再讀資料檔。
 */
export async function scan(root, old = new Map()) {
  const files = (await walk(root)).sort();
  const at = new Map(files.map((f) => [f.normalize("NFC"), f]));
  const out = new Map();
  const before = new Map([...old.values()].map((x) => [x.file, x]));
  for (const file of files) {
    if (!VIDEO.test(file)) continue;
    const name = bare(file.normalize("NFC"));
    const [json, cover] = [at.get(`${name}.json`), at.get(`${name}-cover.jpg`) ?? null];
    const s = await stat(file).catch(() => null);
    if (!s?.size) continue;
    const j = json ? await stat(json).catch(() => null) : null;
    const mark = `${s.size}:${Math.round(s.mtimeMs)}:${j ? `${j.size}:${Math.round(j.mtimeMs)}` : ""}:${cover ? 1 : 0}`;
    const had = before.get(file);
    if (had?.mark === mark) {
      if (!out.has(had.id)) out.set(had.id, had);
      continue;
    }
    const d = json ? await readInfo(json) : null;
    const v = d?.video ?? {};
    const rel = relative(root, file).normalize("NFC").split(sep);
    const own = String(v.id ?? "");
    const id = /^[\w-]{1,64}$/.test(own) ? own : `p-${sha256(rel.join("/")).slice(0, 24)}`;
    if (out.has(id)) continue;
    out.set(id, {
      id, file, cover, json: json ?? null, mark,
      send: {
        id, name: basename(rel.at(-1)), path: rel.slice(0, -1), bytes: s.size, at: v.publishedAt ?? null, seconds: v.duration ?? 0, width: v.file?.width ?? 0, height: v.file?.height ?? 0,
        info: d?.["中文欄位"] ? { ...d["中文欄位"], ...(v.account ? { 帳號: v.account } : {}) } : null,
      },
    });
  }
  return out;
}
/** 真的在那個資料夾裡面（捷徑指到外面的不給）。 */
export async function inside(root, file) {
  const [r, f] = await Promise.all([realpath(root), realpath(file)]);
  return f.startsWith(r + sep) ? f : null;
}

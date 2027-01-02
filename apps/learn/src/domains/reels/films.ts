/**
 * NAS 上的微信影片也放進短影音（杜杜龍 2027-01-02）：直接放進課程檔案下載、檔案在 NAS、貼著「微信」標籤的影片。
 * 放哪一類：管理員選的優先；沒選的照標籤自動分，標籤分不出來才看標題和說明。誰看得到照檔案自己的設定（locker/see.ts）。
 */
import { DEPOT, type MixItem, type ReelTopicTab, REEL_TOPIC_TABS, blockedBy, norm, shuffled, tuneOf, watchKindOf } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, rows, st } from "../../kernel/db.ts";
import { net } from "../../kernel/net.ts";
import { type Tag, type TagRow, TAGS, TagBook } from "../depot/tags.ts";
import { rawUrl } from "../locker/raw.ts";
import { type Lock, eyesOf } from "../locker/see.ts";
import { hashOf } from "./pass.ts";

export const FILM_TAG = "微信";
/** 一次排一輪最多拿幾支出來排：有好幾千支，全部排會拖慢打開短影音。 */
const SOME = 300;
export type Film = {
  id: string; title: string; key: string; thumb: string | null; sec: number; ratio: number | null; at: string;
  /** locks 裡的第幾種「誰看得到」。 */
  lock: number;
  /** 哪一個帳號（微信底下那一層資料夾）。 */
  from: string;
  tags: Pick<Tag, "no" | "kind" | "ref" | "name">[];
  topics: ReelTopicTab[];
  how: "auto" | "pick" | "off";
};
export type Films = { list: Film[]; locks: Lock[]; mark: string };
type Raw = { id: string; name: string; file_key: string; thumb_key: string | null; seconds: number; width: number; height: number; level: string; rule_json: string | null; folder_id: string; created_at: string; says: string; nos: string; picked: string | null };

/** 標籤、標題、說明裡有後台「短影音設定」寫的詞就算那一類；最多三類。 */
export function topicsFor(words: Record<ReelTopicTab, readonly string[]>, tags: readonly string[], more: string): ReelTopicTab[] {
  const hit = (text: string) => REEL_TOPIC_TABS.filter((k) => words[k].some((w) => norm(w) && text.includes(norm(w))));
  const byTag = hit(tags.map(norm).join("|"));
  return (byTag.length ? byTag : hit(norm(more))).slice(0, 3);
}
export const cleanTitle = (name: string): string => name.replace(/\.mp4$/i, "");

/** shut＝連只有管理員看得到的也要（後台用）。 */
export async function loadFilms(b: Base, shut: boolean): Promise<Films> {
  const [cat, { topics: words }] = await Promise.all([b.catalog(), b.settings("reels")]);
  const [tagRows, folders, list] = await many<[TagRow, { id: string; parent_id: string; name: string }, Raw]>(
    b.db,
    st(b.db, TAGS),
    st(b.db, "SELECT id, parent_id, name FROM locker_folders WHERE owner_id = ?", DEPOT),
    st(
      b.db,
      `SELECT f.id, f.name, f.file_key, f.thumb_key, f.seconds, f.width, f.height, f.level, f.rule_json, f.folder_id, f.created_at, substr(f.body, 1, 300) AS says, r.topics AS picked,
       (SELECT json_group_array(t.tag_no) FROM depot_file_tags t WHERE t.file_id = f.id) AS nos
       FROM locker_files f LEFT JOIN reel_films r ON r.file_id = f.id
       WHERE f.owner_id = ? AND f.deleted_at IS NULL AND f.file_key LIKE 'nas/%'${shut ? "" : " AND f.level <> 'private'"} ORDER BY f.created_at DESC LIMIT 20000`,
      DEPOT,
    ),
  );
  const book = new TagBook(cat, tagRows);
  const dirs = new Map(folders.map((f) => [f.id, f]));
  const from = (id: string): string => {
    for (let n = 0, f = dirs.get(id); f && n < 9; n++, f = dirs.get(f.parent_id)) if (!dirs.get(f.parent_id)?.parent_id) return f.name;
    return "";
  };
  const locks: Lock[] = [];
  const at = new Map<string, number>();
  const lockOf = (r: Raw): number => {
    const k = `${r.level}|${r.rule_json ?? ""}`;
    if (!at.has(k)) at.set(k, locks.push({ owner_id: DEPOT, level: r.level, rule_json: r.rule_json }) - 1);
    return at.get(k)!;
  };
  const out = list.flatMap((r): Film[] => {
    const tags = [...new Set(parse<number[]>(r.nos, []).flatMap((no) => book.at(no) ?? []))].map(({ no, kind, ref, name }) => ({ no, kind, ref, name }));
    if (!tags.some((t) => t.kind === "cat" && t.ref === FILM_TAG)) return [];
    const title = cleanTitle(r.name);
    const picked = r.picked === null ? null : REEL_TOPIC_TABS.filter((k) => r.picked!.split(",").includes(k));
    return [{
      id: r.id, title, key: r.file_key, thumb: r.thumb_key, sec: r.seconds, ratio: r.width && r.height ? Math.round((r.width / r.height) * 1000) / 1000 : null, at: r.created_at, lock: lockOf(r), from: from(r.folder_id), tags,
      topics: picked ?? topicsFor(words, tags.map((t) => t.name), `${title}|${r.says}`), how: r.picked === "off" ? "off" : picked ? "pick" : "auto",
    }];
  });
  return { list: out, locks, mark: hashOf(out.map((x) => x.id).join()).toString(36) };
}
/** 會員看得到的那些。改了檔案的標籤、誰看得到、後台的分類都要 bump("reels")。 */
export const filmsOf = (b: Base): Promise<Films> => b.snapshot("films", ["reels", "settings"], async () => {
  const x = await loadFilms(b, false);
  return { ...x, list: x.list.filter((f) => f.how !== "off") };
});

/** 短影音專用：微信影片讀不到就當這次沒有，課程的影片照播，不可以整個打不開（不會存起來，下次再讀）。 */
export const filmsSafe = (b: Base): Promise<Films> => filmsOf(b).catch((e: unknown) => (console.error("讀不到微信影片：", (e as Error).message), { list: [], locks: [], mark: "" }));

export const filmReel = (id: string): string => `file:${id}`;
export type FilmChoice = MixItem & { film: Film; tags: string[] };
/** 排一輪用的：他看得到的、身分沒有擋掉的，隨機拿幾百支（沒看過的先）。一個帳號當成一個系列，不會連續好幾支同一個帳號。 */
export async function filmChoices(c: Ctx, f: Films, ok: (x: Film) => boolean, seen: ReadonlySet<string>, rand: () => number): Promise<FilmChoice[]> {
  if (!f.list.length) return [];
  const [eyes, doc, tune] = await Promise.all([eyesOf(c, f.locks), c.settings("topics"), c.settings("reel_tune")]);
  if (tuneOf(tune, "zone", "amway") <= 0) return [];
  const open = f.locks.map((x) => eyes.can(x));
  const kind = watchKindOf(c.viewer);
  const list = f.list.filter((x) => open[x.lock] && ok(x));
  const fresh = list.filter((x) => !seen.has(filmReel(x.id)));
  return shuffled(fresh.length ? fresh : list, rand).slice(0, SOME).flatMap((film) => {
    const tags = film.tags.map((t) => `${t.kind}:${t.ref}`);
    return blockedBy(doc, kind, tags) ? [] : [{ id: filmReel(film.id), course: film.id, series: `wx:${film.from}`, zone: "amway", w: 1, on: Date.parse(film.at) || 0, brands: film.tags.filter((t) => t.kind === "brand").map((t) => t.ref), film, tags }];
  });
}
/** 要播的前一刻再問一次資料庫：剛刪掉、剛改成不給他看的不可以播出來。direct＝別人分享給他的。 */
export async function filmsNow(c: Ctx, ids: readonly string[], direct = false): Promise<Map<string, { title: string; key: string; thumb: string | null; sec: number; ratio: number | null; at: string; caption: string; author: string; open: boolean; lock: Lock }>> {
  if (!ids.length) return new Map();
  const list = await rows<Raw & { origin_json: string | null }>(
    c.db,
    `SELECT f.id, f.name, f.file_key, f.thumb_key, f.seconds, f.width, f.height, f.level, f.rule_json, f.created_at, f.origin_json, r.topics AS picked
     FROM locker_files f LEFT JOIN reel_films r ON r.file_id = f.id WHERE f.id IN (SELECT value FROM json_each(?)) AND f.owner_id = ? AND f.deleted_at IS NULL AND f.file_key LIKE 'nas/%'`,
    JSON.stringify(ids), DEPOT,
  );
  const locks = list.map((r): Lock => ({ owner_id: DEPOT, level: r.level, rule_json: r.rule_json }));
  const eyes = await eyesOf(c, locks);
  return new Map(list.map((r, i) => {
    const o = parse<{ caption?: string; author?: string } | null>(r.origin_json, null);
    return [r.id, {
      title: cleanTitle(r.name), key: r.file_key, thumb: r.thumb_key, sec: r.seconds, ratio: r.width && r.height ? r.width / r.height : null, at: r.created_at, caption: o?.caption ?? "", author: o?.author ?? "",
      open: eyes.can(locks[i]!, direct) && r.picked !== "off", lock: locks[i]!,
    }];
  }));
}
export type FilmNow = NonNullable<ReturnType<Awaited<ReturnType<typeof filmsNow>>["get"]>>;
export const filmPic = (b: Base, x: Pick<Film, "thumb">): Promise<string | null> => rawUrl(b.env, x.thumb);

/**
 * 家裡的 NAS 現在有沒有回應：停電、斷網的時候整批先不放，不可以讓人卡在播不出來的影片。
 * 每台機器一分鐘問一次；wait＝還不知道時等它回答（最多 0.8 秒），剛打開的第一批不等。
 */
export async function nasUp(c: Ctx, wait: boolean): Promise<boolean> {
  const home = c.env.NAS_URL?.replace(/\/+$/, "");
  if (!home || !c.env.NAS_SECRET) return false;
  const had = c.mem.note<boolean>("nas-up");
  if (had !== undefined) return had;
  const ask = net.fetch(`${home}/ok`, { signal: AbortSignal.timeout(800) }).then((r) => r.ok, () => false).then((ok) => (c.mem.keep("nas-up", ok, 60_000), ok));
  if (wait) return ask;
  c.after(ask, "NAS 有沒有回應");
  return false;
}

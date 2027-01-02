/**
 * 打開別人分享的短影音：網址 → 哪一支、哪一段；以及 LINE、Facebook 上的預覽卡。
 * 以前分享出去的每一種寫法都要認得：
 *   /reel/<課程網址>/<分享編號>?at=秒-密碼（現在的）、/reel/<課程網址>?lesson=教材編號&at=…、/reel/<開場短影音編號>、
 *   /reel/<很早以前的代碼>、/?c=<同一種代碼>、/?rp=<課程網址>/<分享編號>&at=…、/?reel=<教材編號>&at=…
 */
import type { CardHook, CardPage, PageCard } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { isListed } from "../../shared.ts";
import type { Course, Lesson } from "../catalog/types.ts";
import { whyNot } from "../locker/see.ts";
import { nasUp } from "../media/nas.ts";
import { lessonAt, lessonCard, ogImage } from "../share/cards.ts";
import { partsOf, resolveAt } from "../share/at.ts";
import { lessonCues } from "../speech/cues.ts";
import { type Clip, clipsOf } from "./clips.ts";
import { type FilmNow, filmPic, filmReel, filmsNow } from "./films.ts";
import { clipPoster, posterOf, type Show } from "./items.ts";
import { atOf, checkAt, clipFrom, dayClip } from "./pass.ts";
import { isReel } from "./pool.ts";

type Found = { l: Lesson; on: Course; at: string | null } | { clip: Clip } | { film: FilmNow; file: string } | null;
export async function findShared(c: Ctx, parts: string[], q: URLSearchParams): Promise<Found> {
  const at = q.get("at");
  if (parts[0] !== "reel") {
    const rp = q.get("rp");
    if (rp) return findShared(c, ["reel", ...partsOf(rp)], q);
    const code = q.get("c");
    if (code) return byCode(c, code);
    const l = (await c.catalog()).lessons.get(q.get("reel") ?? "");
    return l ? { l, on: l.course, at } : null;
  }
  const rest = parts.slice(1);
  if (rest.length === 1 && !q.get("lesson")) {
    const clip = (await clipsOf(c)).find((x) => x.id === rest[0]);
    if (clip) return { clip };
    const film = (await filmsNow(c, [rest[0]!], true)).get(rest[0]!);
    return film ? { film, file: rest[0]! } : byCode(c, rest[0]!);
  }
  // 最後一段是分享編號；沒有的話整段都是課程網址，教材寫在 ?lesson=。
  const no = /^\d+$/.test(rest.at(-1) ?? "") ? rest.at(-1)! : null;
  const ways: [string[], string][] = [...(no ? [[rest.slice(0, -1), no] as [string[], string]] : []), [rest, q.toString()]];
  for (const [path, search] of ways) {
    if (!path.length) continue;
    const hit = await resolveAt(c, `/${path.map(encodeURIComponent).join("/")}`);
    const on = hit.kind === "course" ? (await c.catalog()).courses.get(hit.id) : undefined;
    const l = on && lessonAt(on, new URLSearchParams(search));
    if (l) return { l, on, at };
  }
  return null;
}
/** 很早以前的分享代碼：代碼本身就是伺服器發的，直接算出那一秒的密碼。 */
async function byCode(c: Ctx, code: string): Promise<Found> {
  const r = /^[\w-]{1,40}$/.test(code) ? await row<{ lesson_id: string; start: number }>(c.db, "SELECT lesson_id, start FROM reel_codes WHERE code = ?", code) : null;
  const l = r && (await c.catalog()).lessons.get(r.lesson_id);
  return l ? { l, on: l.course, at: await atOf(c.env, l.id, r.start) } : null;
}

const GONE = "這支影片已經刪除或移除";
const WHY = { bad: "這個短影音連結不正確", wait: "連結打錯太多次，請 10 分鐘後再試" } as const;
const canShow = (l: Lesson): boolean => isReel(l) && isListed(l.course);
/**
 * 分享的那一支（放在第一支）；打不開就回一句給人看的話，後面照樣給平常的推薦。
 * 放在 NAS 上的影片，NAS 剛好沒有回應：回 null，什麼都不說、直接看別支。
 * 網址上的密碼對，就播朋友分享的那一段；舊網址沒寫密碼的，播今天那一段。
 */
export async function openShared(c: Ctx, href: string): Promise<{ show: Show } | { lost: string } | null> {
  let url: URL;
  try {
    url = new URL(href, c.url.origin);
  } catch {
    return { lost: WHY.bad };
  }
  const [hit, { clipSec: len }] = await Promise.all([findShared(c, partsOf(url.pathname), url.searchParams), c.settings("reels")]);
  if (!hit) return { lost: /^\/reel\/[^/]+$/.test(url.pathname) || url.searchParams.has("c") ? "這個短影音連結已經失效" : GONE };
  if ("clip" in hit) return { show: { id: `clip:${hit.clip.id}`, clip: hit.clip } };
  if ("film" in hit && hit.film.open && !(await nasUp(c, true))) return null;
  if ("film" in hit) return hit.film.open ? { show: { id: filmReel(hit.file), film: hit.film, file: hit.file } } : { lost: hit.film.lock.level === "private" ? GONE : whyNot(hit.film.lock.level, !!c.viewer, hit.film.lock.owner_id) };
  if (!canShow(hit.l)) return { lost: GONE };
  const ok = await checkAt(c, hit.l, hit.at, len);
  if (!ok.ok && ok.why !== "none") return { lost: WHY[ok.why] };
  const part = ok.ok ? clipFrom(hit.l, ok.start, len) : dayClip(hit.l, len, c.ms);
  return { show: { id: hit.l.id, l: hit.l, ...part } };
}

/** GET /reels/captions/:id?at=秒-密碼：這一段的字幕，秒數從這一段的開頭算（舞台 run/captions.ts 的格式）。 */
export async function reelCaptions(c: Ctx): Promise<Response> {
  const l = (await c.catalog()).lessons.get(c.params["id"]!);
  if (!l || !canShow(l)) return notFound("這支短影音");
  const { clipSec: len } = await c.settings("reels");
  const ok = await checkAt(c, l, c.q("at") ?? null, len);
  if (!ok.ok) return notFound("這一段字幕");
  const part = clipFrom(l, ok.start, len);
  const cues = (await lessonCues(c, l, part)).map((x) => [Math.max(0, x.s - part.start), x.e - part.start, x.t]);
  return Response.json({ cues }, { headers: { "cache-control": "private, max-age=3600" } });
}

/** 短影音分享出去的預覽卡：和教材同一張，圖換成那一段的畫面。 */
export const cardOfReel: CardHook = async (c: Ctx, { path, parts, q }: CardPage): Promise<PageCard | null> => {
  if (parts[0] !== "reel" && !(path === "/" && (q.has("rp") || q.has("c") || q.has("reel")))) return null;
  const hit = await findShared(c, parts, q);
  if (!hit) return null;
  if ("clip" in hit) return { name: hit.clip.title, image: hit.clip.cover ? ogImage(hit.clip.cover, 0) : null, first: clipPoster(hit.clip) };
  if ("film" in hit) return hit.film.lock.level === "private" ? null : { name: hit.film.title, image: await filmPic(c, hit.film) };
  if (!canShow(hit.l)) return null;
  const card = await lessonCard(c, hit.l, hit.on);
  const len = (await c.settings("reels")).clipSec;
  const at = hit.at ?? (await atOf(c.env, hit.l.id, dayClip(hit.l, len, c.ms).start));
  return { ...card, image: `/api/v2/reels/frame?id=${encodeURIComponent(hit.l.id)}&at=${encodeURIComponent(at)}`, first: posterOf(hit.l) };
};

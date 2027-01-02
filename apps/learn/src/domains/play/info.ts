/** 播一筆教材要的資料（GET /lessons/:id/play）：從哪裡播、起訖、上次停在哪裡、播完接哪一筆。 */
import { type PlayInfo, type PlaySource, type Seen, NO_CELLS, resumeAt } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { fail, hmac, notFound } from "../../kernel/http.ts";
import { net } from "../../kernel/net.ts";
import { type CourseGate, coverOf, lessonPic, pubUrl, whosOf } from "../catalog/index.ts";
import type { Course, Lesson } from "../catalog/types.ts";
import { audioUrl } from "../media/audio.ts";
import { clipUrl } from "../media/clip.ts";
import { gjFind } from "../media/ganjing.ts";
import { muxFile, muxPlay } from "../media/mux.ts";
import { secretOf } from "../reels/pass.ts";
import { lessonHasCues } from "../speech/cues.ts";
import { smallFiles } from "../speech/small.ts";
import { soundFiles } from "../speech/youtube.ts";
import { openLesson } from "./page.ts";

/** 簽過的網址可以用多久：看很長的課、暫停去吃飯回來都還能播。 */
const HOURS = 12 * 3600;
type Watched = { pct: number; pos: number | null; done: number; cells: string };

export async function playInfo(c: Ctx): Promise<PlayInfo> {
  const cat = await c.catalog();
  const found = cat.lessons.get(c.params["id"]!) ?? notFound("這一筆教材");
  const me = c.viewer?.id;
  const [g, seen, rules] = await Promise.all([
    c.gate(),
    me ? row<Watched>(c.watch, "SELECT pct, pos_sec AS pos, done_at IS NOT NULL AS done, cells FROM watch WHERE member_id = ? AND play_id = ?", me, found.play) : null,
    c.settings("learn"),
  ]);
  const l = openLesson(cat, g, found.id);
  // 在哪一門課的頁面播（連結區塊帶進來的教材，下一筆要照那一頁的順序接）。
  const asked = cat.courses.get(c.q("on") ?? "");
  const x = asked && (asked.items.includes(l) || asked.full.includes(l)) && g.course(asked, true).why !== "draft" ? asked : l.course;
  const start = Math.max(0, l.start ?? 0);
  const end = l.end ?? (l.media?.seconds || null);
  const my: Seen | null = seen && { pct: seen.pct, pos: seen.pos, done: seen.done === 1 };
  const [source, sound, opus, who, key, cues] = await Promise.all([sourceOf(c, l), soundOf(c, l), opusOf(c, l), l.people[0] ? whosOf(c, g, [l.people[0]]) : [], me && !c.viewing ? ticketOf(c.env, me, l.play, c.ms) : "", lessonHasCues(c, l)]);
  const no = x.nos.get(l.id);
  return {
    lesson: l.id, play: l.play, course: x.id, title: l.title, sub: x.title, path: `${x.path}?${no ?? `lesson=${encodeURIComponent(l.id)}`}`,
    source, sound, opus, start, end, from: resumeAt(start, end, my), cells: seen?.cells || NO_CELLS,
    ratio: l.media!.ratio, pic: lessonPic(l) ?? coverOf(x.art, x.series?.art ?? null), who: who[0] ?? null,
    faces: l.people.flatMap((s) => s.person.photos.map((x) => pubUrl(x.key, x.ver))),
    captions: cues, next: nearOf(g, x, l, 1), last: nearOf(g, x, l, -1), key, every: rules.everySec,
  };
}

async function sourceOf(c: Ctx, l: Lesson): Promise<PlaySource> {
  const m = l.media;
  if (!m) return fail(404, "no_media", "這一筆沒有影片或聲音");
  if (m.type === "youtube") return { type: "yt", id: m.ref };
  if (m.type === "clip") return { type: "file", url: clipUrl(m.ref), sound: false };
  if (m.type === "gj") return { type: "hls", url: (await freshGj(c, m.ref)) ?? m.hls ?? fail(404, "no_media", "乾淨世界找不到這支影片，請稍後再試"), zero: 0 };
  if (m.type === "audio") return { type: "file", url: (await audioUrl(c.env, m.ref, HOURS)) ?? fail(503, "busy", "這個聲音檔暫時不能播放，請稍後再試"), sound: true };
  const cut = l.start !== null || l.end !== null;
  const url = await muxPlay(c.env, m.ref, { seconds: HOURS, ...(cut ? { from: l.start ?? 0, ...(l.end === null ? {} : { to: l.end }) } : {}) });
  return { type: "hls", url: url ?? fail(503, "busy", "這支影片暫時不能播放，請稍後再試"), zero: cut ? Math.max(0, Math.floor(l.start ?? 0)) : 0 };
}
/** YouTube 影片存過聲音檔的：縮小畫面、只聽聲音時改播它（YouTube 自己的一縮小就會停）。 */
async function soundOf(c: Ctx, l: Lesson): Promise<string | null> {
  const key = l.media?.type === "youtube" ? (await soundFiles(c)).get(l.media.ref) : undefined;
  return key ? audioUrl(c.env, key, HOURS) : null;
}
/** 壓小的那一份（Opus）：手機播得了就優先用，檔案只有四分之一。 */
async function opusOf(c: Ctx, l: Lesson): Promise<string | null> {
  const key = l.media?.type === "youtube" ? (await smallFiles(c)).get(l.media.ref) : undefined;
  return key ? audioUrl(c.env, key, HOURS) : null;
}
/**
 * GET /lessons/:id/sound：把聲音存進手機要的那個檔（聽課模式「存到手機」，沒網路也能聽）。
 * 我們主機的影片是一小段一小段的串流，要有附帶的聲音檔才存得了；只開放一段的不給整支。
 * ?opus=1＝這支手機播得了 Opus，有壓小的就給壓小的。
 */
export async function soundFile(c: Ctx): Promise<{ url: string }> {
  const cat = await c.catalog();
  const l = openLesson(cat, await c.gate(), c.params["id"]!);
  const m = l.media ?? notFound("這一筆的聲音");
  if (m.type === "mux" && l.start === null && l.end === null) {
    const url = await muxFile(c.env, m.ref, "audio.m4a");
    const res = await net.fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (res?.ok) return { url };
  } else if (m.type === "audio" || m.type === "clip" || m.type === "youtube") {
    const s = m.type === "youtube" ? null : await sourceOf(c, l);
    const url = s?.type === "file" ? s.url : ((c.q("opus") === "1" ? await opusOf(c, l) : null) ?? (await soundOf(c, l)));
    if (url) return { url };
  }
  return fail(409, "no_file", "這一筆只有影片，沒有可以存的聲音檔");
}
/** 乾淨世界的播放網址會過期，播之前重新問；同一支十分鐘內不重複問。問不到就用存著的那個。 */
async function freshGj(c: Ctx, ref: string): Promise<string | null> {
  const k = `gj:${ref}`;
  const had = c.mem.note<string>(k);
  if (had) return had;
  const url = (await gjFind([ref]).catch(() => null))?.get(ref)?.hls ?? null;
  if (url) c.mem.keep(k, url, 600_000);
  return url;
}
/** 播完自動接哪一筆、上一筆是哪一筆：照這一頁的順序，跳過打不開、沒有影音的；完整版影片前後都不接。 */
function nearOf(g: CourseGate, x: Course, l: Lesson, way: 1 | -1): PlayInfo["next"] {
  const at = x.items.indexOf(l);
  if (at < 0) return null;
  const n = (way > 0 ? x.items.slice(at + 1) : x.items.slice(0, at).reverse()).find((y) => y.media && y.play !== l.play && g.lesson(y, true).open);
  return n ? { id: n.id, title: n.title } : null;
}

/** 回報學習時數的憑據：誰、哪一段影片、什麼時候拿到播放的。沒有它就不算時數，也算得出最多可能看了多久。 */
const sign = async (env: Env, me: string, play: string, ms: number): Promise<string> => (await hmac(secretOf(env) || "watch", `watch|${me}|${play}|${ms}`)).slice(0, 24);
export const ticketOf = async (env: Env, me: string, play: string, ms: number): Promise<string> => `${ms}-${await sign(env, me, play, ms)}`;
/** 憑據是真的就回拿到的時間；過了 60 天（離線看完很久才連網）、或是假的都回 null。 */
export async function readTicket(env: Env, me: string, play: string, key: unknown, now: number): Promise<number | null> {
  const m = typeof key === "string" ? /^(\d{13})-([0-9a-f]{24})$/.exec(key) : null;
  const ms = m ? Number(m[1]) : NaN;
  return m && ms <= now + 60_000 && ms > now - 60 * 86_400_000 && m[2] === (await sign(env, me, play, ms)) ? ms : null;
}

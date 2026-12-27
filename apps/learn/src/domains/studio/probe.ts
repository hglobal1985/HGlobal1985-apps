/** 貼上網址（或傳好聲音檔）：自動帶出標題、長度、日期、像是誰分享的，同時把影片記下來，發布時才認得。 */
import { type FileDoc, type MediaInfo, type PersonDoc, type Probe, dayIn, fileKind, googleFile, httpsUrl, isSuper, kindOfLink, minutesOf, nameWithoutExt, norm, studioId, videoLink } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import type { CourseGate } from "../catalog/access.ts";
import type { Catalog } from "../catalog/types.ts";
import { askDrive, bytesOf, driveKey, factOf, saveFacts, whatOf } from "../media/drive.ts";
import { type Found, findVideo, muxFind, saveMedia } from "../media/videos.ts";
import { pageInfo } from "../../kernel/webpage.ts";

const NONE: Probe = { media: null, file: null, list: null, title: "", on: null, minutes: 0, people: [], same: [] };

/** 標題裡有沒有認得的名字（「王示範－夢想從這裡開始」）。名字要兩個字以上；長的先比，比到的就挖掉。 */
export async function guessPeople(c: Base, cat: Catalog, titles: readonly string[]): Promise<PersonDoc[][]> {
  const names = [...cat.names].filter(([k, p]) => k.length >= 2 && p.lessons.length > 0).sort((x, y) => y[0].length - x[0].length);
  const found = titles.map((title) => {
    let left = norm(title);
    const hits = new Map<string, number>();
    for (const [key, p] of names) {
      const at = left.indexOf(key);
      if (at < 0) continue;
      if (!hits.has(p.id)) hits.set(p.id, at);
      left = left.replaceAll(key, "\u0001".repeat(key.length));
    }
    return [...hits].sort((x, y) => x[1] - y[1]).slice(0, 3).map(([id]) => id);
  });
  const ids = [...new Set(found.flat())];
  if (!ids.length) return titles.map(() => []);
  const list = new Map((await rows<{ id: string; name: string; rank: string; title: string }>(c.db, "SELECT id, name, rank, title FROM people WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(ids))).map((r) => [r.id, r]));
  return found.map((who) => who.flatMap((id): PersonDoc[] => (list.has(id) ? [{ ...list.get(id)!, role: "speaker", face: false }] : [])));
}
const guessOne = async (c: Ctx, title: string): Promise<PersonDoc[]> => (await guessPeople(c, await c.catalog(), [title]))[0]!;
/** 還有哪幾張卡用了同一支影片：只說貼的人自己看得到的。 */
const sameIn = (cat: Catalog, g: CourseGate, id: string): Probe["same"] => {
  const seen = new Set<string>();
  return [...cat.lessons.values()].flatMap((l) => (l.media?.id === id && !seen.has(l.course.id) && g.course(l.course).see && seen.add(l.course.id) ? [{ title: l.course.title, path: l.course.path }] : [])).slice(0, 5);
};
async function video(c: Ctx, f: Found): Promise<Probe> {
  const [cat, g] = await Promise.all([c.catalog(), c.gate(), saveMedia(c, f).run()]);
  const { on, ...media } = f;
  return { ...NONE, media, title: f.title, on, minutes: minutesOf({ media: f.id, start: null, end: null, minutes: 0 }, f.seconds), people: (await guessPeople(c, cat, [f.title]))[0]!, same: sameIn(cat, g, f.id) };
}

const link = (u: URL, name: string, type: string): FileDoc => ({ id: studioId("f"), main: true, name, kind: "link", type, key: null, hash: null, url: u.toString(), size: 0, mime: "" });

export async function probe(c: Ctx): Promise<Probe> {
  if (!(await c.reach()).any && !(await c.catalog()).speakers.has(c.me.id)) return fail(403, "forbidden", "你沒有編輯課程的權限");
  const b = await c.body<{ url?: unknown; audio?: { key?: unknown; seconds?: unknown; name?: unknown } }>();
  if (b.audio) return sound(c, String(b.audio.key ?? ""), Number(b.audio.seconds) || 0, String(b.audio.name ?? ""));
  const input = String(b.url ?? "").trim();
  const mux = /^(?:https:\/\/(?:stream|player)\.mux\.com\/)?([A-Za-z0-9]{30,60})(?:\.m3u8|[/?].*)?$/.exec(input);
  if (mux && !isGanjingLike(mux[1]!)) {
    if (!isSuper(c.me)) return fail(403, "forbidden", "Mux 影片只有超級管理員可以設定，請改用 YouTube、乾淨世界或聲音檔");
    const f = (await muxFind(c.env, mux[1]!)) ?? fail(404, "video_gone", "Mux 找不到這支影片，請確認播放編號");
    return f.dead ? fail(400, "video_blocked", f.dead) : video(c, f);
  }
  const v = videoLink(input);
  if (v?.type === "youtube-list" || v?.type === "gj-list") return { ...NONE, list: { type: v.type, ref: v.ref } };
  const f = await findVideo(c, input);
  if (f) return video(c, f);
  const u = httpsUrl(input) ?? fail(400, "bad_url", "這不是網址，請貼上 https:// 開頭的網址");
  const g = googleFile(u.href);
  const said = g && driveKey(c) ? await askDrive(c, g.id).catch(() => null) : null;
  if (g && said) {
    // Google 說得出這是什麼：名稱、種類、大小都照它的（簡報檔的網址長得像 Google 簡報，不能看網址）。
    await saveFacts(c, factOf(g.id, said));
    const title = nameWithoutExt(said.name) || fileKind(whatOf(said)).title;
    return { ...NONE, file: { ...link(u, title, whatOf(said)), size: bytesOf(said) }, title, on: dayIn(title), people: await guessOne(c, title) };
  }
  const page = await pageInfo(u);
  const type = kindOfLink(u, page.title ?? "");
  const title = page.title ?? fileKind(type).title;
  return { ...NONE, file: link(u, title, type), title, on: page.on, people: page.title ? await guessOne(c, page.title) : [] };
}
const isGanjingLike = (id: string): boolean => /^1/.test(id) && id.length >= 20 && id.length <= 40;

/** 剛傳好的聲音檔：長度由瀏覽器讀（伺服器解不了聲音），其他用伺服器知道的。 */
async function sound(c: Ctx, key: string, seconds: number, name: string): Promise<Probe> {
  const own = await row<{ key: string }>(c.db, "SELECT b.key FROM uploads u JOIN blobs b ON b.hash = u.hash WHERE u.member_id = ? AND b.key = ? LIMIT 1", c.me.id, key);
  if (!own) return fail(400, "upload_again", "找不到剛剛傳的聲音檔，請重新上傳一次");
  const title = name.replace(/\.[a-z0-9]{1,8}$/i, "").trim().slice(0, 120);
  const sec = Math.min(86_400, Math.max(0, Math.round(seconds)));
  const media: MediaInfo = { id: `r2:${key}`, type: "audio", ref: key, seconds: sec, ratio: null, title, poster: null, hls: null, dead: null };
  await saveMedia(c, { ...media, on: null }).run();
  return { ...NONE, media, title, minutes: sec ? Math.ceil(sec / 60) : 0, people: await guessOne(c, title) };
}

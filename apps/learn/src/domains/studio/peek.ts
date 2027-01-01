/** 編輯時先看、先聽一下：聲音檔轉到簽過的網址；Mux 影片給某一秒的畫面（挑封面、對時間用）。 */
import { type FrameAnswer, isHq, isSuper } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { fail, notFound, redirect } from "../../kernel/http.ts";
import { audioUrl } from "../media/audio.ts";
import { answerOf, askFrame } from "../media/frames.ts";
import { muxShotUrl } from "../media/mux.ts";
import { audioKey } from "./proof.ts";
import { deskOf } from "./rules.ts";

/** 他可以碰的才給：能編的卡裡有這支、自己上台的那一筆就是這支，或這幾天自己剛傳的聲音檔。 */
export async function mayPeek(c: Ctx, media: string): Promise<boolean> {
  const d = await deskOf(c);
  if (isHq(d.me)) return true;
  for (const l of d.cat.lessons.values()) if (l.media?.id === media && (d.reach.materials(l.course) || l.people.some((p) => p.person.member === d.me.id))) return true;
  const key = audioKey(media);
  return !!key && !!(await row(c.db, "SELECT 1 ok FROM uploads u JOIN blobs b ON b.hash = u.hash WHERE u.member_id = ? AND b.key = ? LIMIT 1", d.me.id, key));
}
/** POST /studio/frames { media, sec, again }：選好的那一格先抓；再問一次就是看抓好了沒。能上傳封面的人就可以用；我們主機的影片要能編那一張卡。 */
export async function wantFrame(c: Ctx): Promise<FrameAnswer> {
  const b = await c.body<{ media?: unknown; sec?: unknown; again?: unknown }>();
  const [media, sec] = [String(b.media ?? ""), Number(b.sec)];
  if (!/^(yt|mux):/.test(media) || !Number.isFinite(sec) || sec < 0 || sec > 86_400) return fail(400, "bad_input", "這支影片不能用某一秒當封面");
  if (!(await c.reach()).any && !(await c.catalog()).speakers.has(c.me.id)) return fail(403, "forbidden", "你沒有換封面的權限");
  if (media.startsWith("mux:") && !isSuper(c.me) && !(await mayPeek(c, media))) return fail(403, "forbidden", "你沒有編輯這張卡的權限");
  if (!(await row(c.db, "SELECT 1 ok FROM media WHERE id = ?", media))) return notFound("這支影片");
  return answerOf(await askFrame(c, media, Math.round(sec * 1000) / 1000, b.again === true ? 0 : undefined));
}
export async function peek(c: Ctx): Promise<Response> {
  const media = c.q("media") ?? "";
  const mux = /^mux:([A-Za-z0-9]{20,60})$/.exec(media)?.[1];
  const key = audioKey(media);
  if (!mux && !key) return fail(404, "not_found", "這支影片不能在這裡先看");
  if (!(mux && isSuper(c.me)) && !(await mayPeek(c, media))) return fail(403, "forbidden", "你沒有編輯這張卡的權限");
  const url = mux ? await muxShotUrl(c.env, mux, Number(c.q("at")) || 0, 640) : await audioUrl(c.env, key!);
  return url ? redirect(url, 302, { "cache-control": "private, max-age=600" }) : fail(503, "not_ready", "影片服務還沒設定好");
}

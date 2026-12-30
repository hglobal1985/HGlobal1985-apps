/**
 * 影片失效：每天把用到的 YouTube、乾淨世界影片問一次還在不在（YouTube 50 支只花 1 點免費額度）。
 * 被刪、改成私人、不准放在別的網站的，當天就出現在「今天」；又看得到了會自己消失。沒問到的不算失效。
 * 會員先看到的，按「通知網站管理員」：馬上再問一次，真的失效了立刻放進「今天」，並通知超級管理員（杜杜龍 2026-12-30）。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { notify } from "../../kernel/notify.ts";
import { holders } from "../../kernel/org.ts";
import { seenKey, unseen } from "../../kernel/seen.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { bump } from "../../kernel/versions.ts";
import { isSuper } from "../../shared.ts";
import type { Lesson } from "../catalog/index.ts";
import { gjFind, GJ_GONE } from "../media/ganjing.ts";
import { type Found, youtubeFind, YT_GONE } from "../media/videos.ts";

type Row = { id: string; type: string; ref: string; dead_at: string | null; dead_why: string };
const LIST = "SELECT id, type, ref, dead_at, dead_why FROM media WHERE type IN ('youtube', 'gj')";
/** 一次忽然多這麼多支失效，比較像是對方出問題：這次不算。 */
const TOO_MANY = { n: 10, part: 0.2 };

const usesOf = async (b: Base): Promise<Map<string, Lesson[]>> => {
  const out = new Map<string, Lesson[]>();
  for (const l of (await b.catalog()).lessons.values()) if (l.media) out.set(l.media.id, [...(out.get(l.media.id) ?? []), l]);
  return out;
};
async function ask(b: Base, list: readonly Row[]): Promise<Map<string, string | null>> {
  const refs = (type: string) => list.filter((r) => r.type === type).map((r) => r.ref);
  const [yt, gj] = await Promise.all([youtubeFind(b.env, refs("youtube")), gjFind(refs("gj"))]);
  const why = (got: Found | null | undefined, gone: string) => (got === undefined ? undefined : got === null ? gone : (got.dead ?? null));
  return new Map(list.flatMap((r) => {
    const w = r.type === "gj" ? why(gj.get(r.ref), GJ_GONE) : why(yt.get(r.ref), YT_GONE);
    return w === undefined ? [] : [[r.id, w] as const];
  }));
}
async function mark(b: Base, list: readonly Row[], got: ReadonlyMap<string, string | null>): Promise<{ lost: string[]; back: string[] }> {
  const lost = list.filter((r) => !r.dead_at && got.get(r.id));
  const back = list.filter((r) => r.dead_at && got.get(r.id) === null);
  if (lost.length || back.length) {
    await write(b.db, [
      st(b.db, "UPDATE media SET dead_at = ?2, dead_why = j.value ->> 1, checked_at = ?2 FROM json_each(?1) j WHERE media.id = j.value ->> 0", JSON.stringify(lost.map((r) => [r.id, got.get(r.id)])), b.now),
      st(b.db, "UPDATE media SET dead_at = NULL, dead_why = '', checked_at = ?2 WHERE id IN (SELECT value FROM json_each(?1))", JSON.stringify(back.map((r) => r.id)), b.now),
      bump(b.db, "catalog"),
    ]);
  }
  return { lost: lost.map((r) => r.id), back: back.map((r) => r.id) };
}
/** 每天一次；回做了什麼。 */
export async function checkLost(b: Base): Promise<string> {
  const [all, uses] = await Promise.all([rows<Row>(b.db, LIST), usesOf(b)]);
  const list = all.filter((r) => uses.has(r.id));
  const got = await ask(b, list);
  const fresh = list.filter((r) => !r.dead_at && got.get(r.id)).length;
  if (fresh >= TOO_MANY.n && fresh > list.length * TOO_MANY.part) return `一次有 ${fresh} 支說看不到，像是對方出問題，這次先不算`;
  const { lost, back } = await mark(b, list, got);
  return `問了 ${got.size} 支：新失效 ${lost.length}、又看得到 ${back.length}`;
}
/** POST /imports/lost/:id/again：再問一次；又看得到就從「今天」拿掉。 */
export async function lookAgain(c: Ctx): Promise<{ ok: true }> {
  const list = (await rows<Row>(c.db, "SELECT id, type, ref, dead_at, dead_why FROM media WHERE id = ?", c.params.id!)) as [Row?];
  if (!list[0]) return notFound("這支影片");
  const got = await ask(c, [list[0]]);
  if (!got.size) return fail(502, "video_down", "現在問不到，請稍後再試");
  if (got.get(list[0].id)) return fail(409, "still_lost", "還是看不到，請換一支影片，或到原本的網站把它打開");
  await mark(c, [list[0]], got);
  return { ok: true };
}

/** POST /lessons/:id/broken：看課的人說這一支播不出來。同一支影片一天只留一則，不會洗版。 */
export async function tellBroken(c: Ctx): Promise<{ ok: true }> {
  const l = (await c.catalog()).lessons.get(c.params["id"] ?? "");
  if (!l?.media) return notFound("這支影片");
  const [r] = await rows<Row>(c.db, `${LIST} AND id = ?`, l.media.id);
  // 影片網站這一刻問不到，也要讓管理員知道有人播不出來。
  const got = r ? await ask(c, [r]).catch(() => new Map<string, string | null>()) : new Map<string, string | null>();
  if (r && got.size) await mark(c, [r], got);
  const why = got.get(l.media.id) || r?.dead_why || "";
  await notify(c, {
    type: "video_down", to: await holders(c, ["super_admin"]), group: `video:${l.media.id}`, title: `影片播不出來：${l.title || l.course.title}`,
    body: `${c.viewer?.name ?? "沒登入的人"}在「${l.course.title}」按了通知。${why ? `原因：${why}` : "影片網站說影片還在，可能是他的網路，請打開看看。"}`, link: `/studio/${l.course.id}?lesson=${l.id}`,
  });
  return { ok: true };
}

type Lost = Row & { at: string; uses: Lesson[] };
async function lostNow(b: Base): Promise<Lost[]> {
  const [all, uses] = await Promise.all([rows<Row>(b.db, "SELECT id, type, ref, dead_at, dead_why FROM media WHERE dead_at IS NOT NULL ORDER BY dead_at DESC LIMIT 300"), usesOf(b)]);
  const list = all.flatMap((r) => (uses.has(r.id) ? [{ ...r, at: r.dead_at!, uses: uses.get(r.id)! }] : []));
  return unseen(b, list, (x) => seenKey("lost", x.id, x.at));
}
export const lostTodos: TodoSource = {
  kind: "lost", label: "影片看不到了", unit: "支", icon: "ph-link-break-fill", tint: "red",
  mine: async (c) => {
    if (!isSuper(c.me)) return { n: 0, items: [] };
    const list = await lostNow(c);
    return {
      n: list.length,
      items: list.slice(0, 50).map((x) => {
        const l = x.uses[0]!;
        return {
          id: seenKey("lost", x.id, x.at), kind: "lost", at: x.at, title: l.title, link: `/studio/${l.course.id}?lesson=${l.id}`,
          lines: [`在：${l.course.title}${x.uses.length > 1 ? `，還有 ${x.uses.length - 1} 個地方` : ""}`, `原因：${x.dead_why}`],
          buttons: [
            { label: "略過", path: "/admin/todos/seen", body: { ids: [seenKey("lost", x.id, x.at)] }, tone: "no" as const, many: true as const },
            { label: "再檢查一次", path: `/imports/lost/${encodeURIComponent(x.id)}/again` },
          ],
        };
      }),
    };
  },
  waiting: async (b) => {
    const list = await lostNow(b);
    if (!list.length) return [];
    const to = await holders(b, ["super_admin"]);
    return list.map((x) => ({ id: x.id, at: x.at, to }));
  },
};

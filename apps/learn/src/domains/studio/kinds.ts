/**
 * 課程設定「誰能看」最上面的四種身分（杜杜龍 2026-12-29）：這一門課要不要照系列、品牌卡的開關。
 * 存的就是後台「四種身分看得到什麼」那一份設定（另外開放、另外不給看），沒有第二份；所以改了馬上生效，不用等發布，也可以復原。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { bandStates, type CourseKinds, FOLLOWS_WHY, isSuper, pointBand, WATCH_LABEL, KIND_LIST_MAX, KIND_TO_SAY, WATCH_KINDS, type KindPick, kindStates, pointKinds } from "../../shared.ts";
import { openCourse } from "./view.ts";

/** GET /studio/courses/:id/kinds：可以打開這張卡的人都看得到；只有超級管理員能改。 */
export async function courseKinds(c: Ctx): Promise<CourseKinds> {
  const { cur } = await openCourse(c, c.params["id"]!);
  return kindsNow(c, cur.id);
}
async function kindsNow(c: Ctx, id: string): Promise<CourseKinds> {
  const [cat, g, { value, ver }] = await Promise.all([c.catalog(), c.gate(), loadSetting(c, "audience")]);
  const x = cat.courses.get(id);
  return { kinds: x ? kindStates(g.shape(x), value) : null, ver, can: isSuper(c.viewer) };
}
const readPick = async (c: Ctx): Promise<{ pick: KindPick; ver?: number; say: string }> => {
  if (!isSuper(c.me)) return fail(403, "forbidden", "只有超級管理員可以改四種身分");
  const b = await c.body<{ kinds?: Record<string, unknown>; ver?: number }>();
  const pick = Object.fromEntries(WATCH_KINDS.flatMap((k) => (typeof b.kinds?.[k] === "string" && Object.hasOwn(KIND_TO_SAY, b.kinds[k]) ? [[k, b.kinds[k]]] : []))) as KindPick;
  if (!Object.keys(pick).length) return fail(400, "bad", "送出的內容不完整，請重新整理後再試");
  return { pick, ver: b.ver, say: WATCH_KINDS.flatMap((k) => (pick[k] ? [`${WATCH_LABEL[k]}${KIND_TO_SAY[pick[k]]}`] : [])).join("、") };
};
/** 系列卡自己的四種身分：底下打勾「繼承」的卡全部跟著（杜杜龍 2026-12-30）。 */
export async function seriesKinds(c: Ctx): Promise<CourseKinds> {
  const [cat, { value, ver }] = await Promise.all([c.catalog(), loadSetting(c, "audience")]);
  const s = cat.series.get(c.params["id"]!) ?? notFound("這個系列");
  return { kinds: bandStates(`series:${s.id}`, value), ver, can: isSuper(c.viewer) };
}
export async function saveSeriesKinds(c: Ctx): Promise<CourseKinds & { undo: UndoInfo }> {
  const { pick, ver, say } = await readPick(c);
  const s = (await c.catalog()).series.get(c.params["id"]!) ?? notFound("這個系列");
  const had = await loadSetting(c, "audience");
  const { undo } = await saveSetting(c, "audience", pointBand(had.value, `series:${s.id}`, pick), ver ?? had.ver, "已改誰能看", `系列「${s.name}」：${say}`);
  c.forget();
  return { ...(await seriesKinds(c)), undo };
}
/** POST { kinds: { consumer: "show" }, ver }：show＝開放、hide＝不給看、plain＝照系列。 */
export async function saveKinds(c: Ctx): Promise<CourseKinds & { undo: UndoInfo }> {
  const { pick, ver, say } = await readPick(c);
  const { d, cur } = await openCourse(c, c.params["id"]!);
  if (d.cat.courses.get(cur.id)?.follows) return fail(409, "follows", FOLLOWS_WHY);
  const had = await loadSetting(c, "audience");
  const next = pointKinds(had.value, [`course:${cur.id}`], pick);
  if (WATCH_KINDS.some((k) => next[k].extra.length > KIND_LIST_MAX || next[k].deny.length > KIND_LIST_MAX)) return fail(400, "too_many", "另外指定的內容已經滿 2,000 個，請到後台「四種身分看得到什麼」整理");
  const { undo } = await saveSetting(c, "audience", next, ver ?? had.ver, "已改誰能看", `《${cur.doc.course.title}》：${say}`);
  c.forget();
  return { ...(await kindsNow(c, cur.id)), undo };
}

/** 節日佈景：把後台「節日佈景」的設定算成真正的日期。前台跟著開機資料拿；其他 App 問 GET /api/v3/skins/now。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { loadSession } from "../../kernel/session.ts";
import { runsSeen, triedSkin, tryCookie } from "../../kernel/try-skin.ts";
import { canPage, isSkin, type Run, runNow, runsOf, SKIN_LIST, type SkinId, skinName } from "../../shared.ts";
import { upgradingPage } from "../../shell/down.ts";
import { festAttr } from "../../shell/fest.ts";

export const runsAt = async (c: Base): Promise<Run[]> => runsOf((await c.settings("festivals")).list, c.ms);
/** 這一刻是哪一款；讀不到設定就當平常，不可以因為佈景擋住正事。 */
export const skinAt = async (c: Base): Promise<SkinId> => runNow(await runsAt(c).catch(() => []), c.ms)?.skin ?? "classic";

/** 這支手機看到的是哪一款：正在試用的照試用的（kernel/try-skin.ts）。 */
export const skinSeen = async (c: Ctx): Promise<SkinId> => triedSkin(c) ?? skinAt(c);
/**
 * 試用一款佈景：GET /preview/skin/<哪一款>?to=<去哪一頁>，off 是結束；down＝看那一款的「升級中」整頁。
 * 掛在 /preview 底下，離線程式才會把存好的舊頁丟掉（apps/app/sw/sw.ts 的 RESET）。只有管得到這一頁的人可以開始，結束誰都可以。
 */
export async function trySkin(c: Ctx): Promise<Response> {
  const id = c.params.id;
  const to = c.q("to") ?? "";
  const go = (cookie?: string): Response => new Response(null, { status: 302, headers: { location: /^\/(?![/\\])[\w\-/?=&%.]*$/.test(to) ? to : "/home", ...(cookie ? { "set-cookie": cookie } : {}), "cache-control": "no-store" } });
  if (id === "off") return go(tryCookie(null));
  await loadSession(c);
  if (!canPage(c.viewer, "festivals")) return go();
  if (isSkin(id)) return go(tryCookie(id));
  if (id !== "down") return go();
  const back = '<a href="/admin/festivals" style="margin-top:14px;color:inherit">回到節日佈景</a></body>';
  return new Response(upgradingPage(festAttr(await runsSeen(c), c.ms)).replace("</body>", back), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** 給其他寰宇 App：現在是哪一檔、接下來有哪幾檔、有哪幾款佈景。公開資料，不用登入。 */
export async function skinsNow(c: Ctx) {
  const runs = await runsAt(c);
  const say = (r: Run) => ({ skin: r.skin, name: skinName(r.skin), title: r.title, from: new Date(r.from).toISOString(), to: new Date(r.to).toISOString() });
  const run = runNow(runs, c.ms);
  return { now: run && say(run), next: runs.filter((r) => r.from > c.ms).map(say), skins: SKIN_LIST.map(({ id, name, kind }) => ({ id, name, kind })) };
}

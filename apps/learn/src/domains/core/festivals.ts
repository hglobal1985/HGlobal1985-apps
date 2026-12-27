/** 節日佈景：把後台「節日佈景」的設定算成真正的日期。前台跟著開機資料拿；其他 App 問 GET /api/v3/skins/now。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Run, runNow, runsOf, SKIN_LIST, type SkinId, skinName } from "../../shared.ts";

export const runsAt = async (c: Base): Promise<Run[]> => runsOf((await c.settings("festivals")).list, c.ms);
/** 這一刻是哪一款；讀不到設定就當平常，不可以因為佈景擋住正事。 */
export const skinAt = async (c: Base): Promise<SkinId> => runNow(await runsAt(c).catch(() => []), c.ms)?.skin ?? "classic";

/** 給其他寰宇 App：現在是哪一檔、接下來有哪幾檔、有哪幾款佈景。公開資料，不用登入。 */
export async function skinsNow(c: Ctx) {
  const runs = await runsAt(c);
  const say = (r: Run) => ({ skin: r.skin, name: skinName(r.skin), title: r.title, from: new Date(r.from).toISOString(), to: new Date(r.to).toISOString() });
  const run = runNow(runs, c.ms);
  return { now: run && say(run), next: runs.filter((r) => r.from > c.ms).map(say), skins: SKIN_LIST.map(({ id, name, kind }) => ({ id, name, kind })) };
}

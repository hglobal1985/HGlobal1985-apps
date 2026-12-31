/** 開關和數字：功能開關、看到幾成算看完、一天可以下載幾次。三項設定放在同一頁一起存，沒動到的不會多留一筆紀錄。 */
import { badSwitches, cleanFlags, saySwitches, SETTINGS, type SwitchDoc, type SwitchVer } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { loadSetting, saveSettings } from "../../kernel/setting.ts";
import type { UndoInfo } from "../../kernel/undo.ts";

type Page = { value: SwitchDoc; ver: SwitchVer };
const KEYS = ["flags", "learn", "downloads", "screen"] as const;

export async function switchesPage(c: Ctx): Promise<Page> {
  const [flags, learn, downloads, screen] = await Promise.all([loadSetting(c, "flags"), loadSetting(c, "learn"), loadSetting(c, "downloads"), loadSetting(c, "screen")]);
  return { value: { flags: flags.value, learn: learn.value, downloads: downloads.value, screen: screen.value }, ver: { flags: flags.ver, learn: learn.ver, downloads: downloads.ver, screen: screen.ver } };
}
/** PUT /admin/switches { change, ver } */
export async function saveSwitches(c: Ctx): Promise<Page & { undo: UndoInfo | null }> {
  const b = await c.body<{ change?: Partial<Record<keyof SwitchDoc, object>>; ver?: Partial<SwitchVer> }>();
  const was = await switchesPage(c);
  const next: SwitchDoc = {
    flags: cleanFlags({ ...was.value.flags, ...b.change?.flags }),
    learn: SETTINGS.learn.clean({ ...was.value.learn, ...b.change?.learn }),
    downloads: SETTINGS.downloads.clean({ ...was.value.downloads, ...b.change?.downloads }),
    screen: SETTINGS.screen.clean({ ...was.value.screen, ...b.change?.screen }),
  };
  const bad = badSwitches(next);
  if (bad) return fail(400, "check", bad);
  const ranks = await ranksOf(c);
  const { who } = next.downloads;
  if (who !== was.value.downloads.who && who.startsWith("rank:") && !ranks.some((r) => r.code === who.slice(5))) return fail(400, "check", "這個獎銜不在會員中心的選單裡");
  const edits = KEYS.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(was.value[k])).map((k) => ({ key: k, change: next[k], ver: b.ver?.[k] }));
  if (!edits.length) return { ...was, undo: null };
  const say = saySwitches(was.value, next, ranks) || "已改開關和數字";
  const [list, undo] = await saveSettings(c, edits, "已改開關和數字", () => say);
  return { value: next, ver: { ...was.ver, ...Object.fromEntries(edits.map((e, i) => [e.key, list[i]!.ver])) }, undo };
}

/**
 * 聊天室下方的選單，兩張：還沒綁定的「綁定｜我的雲端檔案｜小編專區」設給所有人；綁好的逐一掛上「容量統計｜…」那一張。
 * 都是設定、不是傳訊息，不用錢。改了內容或底圖就換 VERSION，下一輪排程自己重做、舊的沒人掛了才刪。
 */
import { type LineAdmin, iso, runNow, SITES, skinFile, type SkinId } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { parse, row, rows, run } from "../../kernel/db.ts";
import type { JobOut } from "../../kernel/jobs.ts";
import { storedFile } from "../../shell/stored.ts";
import { runsAt } from "../core/festivals.ts";
import { lineCall, lineReady } from "./api.ts";

const VERSION = "2026-12-16c";
/** 過節時換成那一款的底圖（杜杜龍 2026-12-27）：版本跟著不一樣，開始和結束那天排程自己重做。 */
export const menuVersion = (skin: SkinId): string => (skin === "classic" ? VERSION : `${VERSION}-${skin}`);
type Menu = { version: string; menu_id: string; bound_id: string; old_json: string; force: number; error: string; at: string };
const NEW: Menu = { version: "", menu_id: "", bound_id: "", old_json: "[]", force: 0, error: "", at: "" };
export const menuRow = async (b: Base): Promise<Menu> => (await row<Menu>(b.db, "SELECT version, menu_id, bound_id, old_json, force, error, at FROM line_menu WHERE id = 1")) ?? NEW;
const save = (b: Base, m: Menu): Promise<number> =>
  run(b.db, "INSERT OR REPLACE INTO line_menu (id, version, menu_id, bound_id, old_json, force, error, at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)", m.version, m.menu_id, m.bound_id, m.old_json, m.force, m.error.slice(0, 200), iso());
/** 後台按「重新做一次」：下一輪排程就做。 */
export const redoMenu = async (b: Base): Promise<number> => save(b, { ...(await menuRow(b)), force: 1, error: "" });
export const menuState = (m: Menu, skin: SkinId): LineAdmin["menu"] => ({ version: m.version, at: m.at || null, error: m.error || null, ok: m.version === menuVersion(skin) && !!m.menu_id && !!m.bound_id && !m.force && !m.error });

const area = (x: number, width: number, action: object) => ({ bounds: { x, y: 0, width, height: 843 }, action });
/** 三格：第一格按了會送出這兩個字，中間直接打開雲端檔案。 */
const design = (first: "綁定" | "容量統計", version: string) => ({
  size: { width: 2500, height: 843 }, selected: true, name: `雲端檔案選單（${first}）${version}`, chatBarText: "選單",
  areas: [
    area(0, 833, { type: "message", label: first, text: first }),
    area(833, 834, { type: "uri", label: "我的雲端檔案", uri: `${SITES.learn}/me/space?openExternalBrowser=1` }),
    area(1667, 833, { type: "message", label: "小編專區", text: "小編專區" }),
  ],
});
async function picture(b: Base, path: string): Promise<ArrayBuffer> {
  const res = (await storedFile(b.env.MEDIA, path)) ?? (await b.env.ASSETS?.fetch(SITES.learn + path));
  if (!res?.ok) throw new Error("找不到選單的底圖");
  return res.arrayBuffer();
}
const drop = (b: Base, id: string): Promise<unknown> => lineCall(b.env, `/richmenu/${id}`, { method: "DELETE" }).catch(() => undefined);
/** 做一張、放上底圖；做到一半失敗就刪掉。 */
async function create(b: Base, first: "綁定" | "容量統計", skin: SkinId): Promise<string> {
  const png = await picture(b, skinFile(skin, first === "綁定" ? "line-menu.png" : "line-menu-bound.png").split("?")[0]!);
  const res = await lineCall(b.env, "/richmenu", { method: "POST", json: design(first, menuVersion(skin)), ms: 10_000 });
  const got = (await res.json().catch(() => null)) as { richMenuId?: string; message?: string } | null;
  if (!res.ok || !got?.richMenuId) throw new Error(`做選單沒有成功（${res.status} ${got?.message ?? ""}）`);
  const up = await lineCall(b.env, `/richmenu/${got.richMenuId}/content`, { method: "POST", body: png, type: "image/png", ms: 15_000, data: true });
  if (up.ok) return got.richMenuId;
  await drop(b, got.richMenuId);
  throw new Error(`放上底圖沒有成功（${up.status}）`);
}

/** 十分鐘一次：需要重做就重做（失敗了六小時後再試），再幫還沒掛上的人掛。 */
export async function menuTick(b: Base): Promise<JobOut> {
  if (!lineReady(b.env)) return;
  // 讀不到設定就這一輪先不做：不可以當成沒有過節，把選單換來換去。
  const [was, runs] = await Promise.all([menuRow(b), runsAt(b)]);
  const skin = runNow(runs, b.ms)?.skin ?? "classic";
  const version = menuVersion(skin);
  let m = was;
  const fresh = m.version === version && m.menu_id && m.bound_id && !m.force;
  if (!fresh && !(m.error && !m.force && b.ms - Date.parse(m.at) < 6 * 3600_000)) {
    const made: string[] = [];
    try {
      made.push(await create(b, "綁定", skin));
      made.push(await create(b, "容量統計", skin));
      const all = await lineCall(b.env, `/user/all/richmenu/${made[0]}`, { method: "POST", ms: 10_000 });
      if (!all.ok) throw new Error(`設成大家的選單沒有成功（${all.status}）`);
      if (m.menu_id) await drop(b, m.menu_id);
      const old = [...new Set([...parse<string[]>(m.old_json, []), ...(m.bound_id ? [m.bound_id] : [])])];
      // 換了新的：每一位都要重新掛一次。
      await run(b.db, "UPDATE line_binds SET menu_id = '' WHERE menu_id <> ''");
      m = { version, menu_id: made[0]!, bound_id: made[1]!, old_json: JSON.stringify(old), force: 0, error: "", at: b.now };
    } catch (e) {
      await Promise.all(made.map((id) => drop(b, id)));
      m = { ...m, force: 0, error: e instanceof Error ? e.message : "沒有成功", at: b.now };
    }
    await save(b, m);
  }
  if (m.version !== version || !m.bound_id) return { note: m.error };
  const list = (await rows<{ id: string }>(b.db, "SELECT line_id AS id FROM line_binds WHERE menu_id = '' LIMIT 500")).map((x) => x.id);
  if (list.length) {
    const res = await lineCall(b.env, "/richmenu/bulk/link", { method: "POST", json: { richMenuId: m.bound_id, userIds: list }, ms: 10_000 });
    if (!res.ok) throw new Error(`掛上選單沒有成功（${res.status}）`);
    await run(b.db, "UPDATE line_binds SET menu_id = ? WHERE line_id IN (SELECT value FROM json_each(?))", m.bound_id, JSON.stringify(list));
  }
  const old = parse<string[]>(m.old_json, []);
  if (old.length && list.length < 500) {
    for (const id of old) await drop(b, id);
    await save(b, { ...m, old_json: "[]" });
  }
}
/** 剛綁好：馬上換成「容量統計」那一張；沒成功也沒關係，排程會補。 */
export async function showBoundMenu(b: Base, line: string): Promise<void> {
  const { bound_id } = await menuRow(b);
  if (!bound_id || !lineReady(b.env)) return;
  const res = await lineCall(b.env, `/user/${encodeURIComponent(line)}/richmenu/${bound_id}`, { method: "POST" }).catch(() => null);
  if (res?.ok) await run(b.db, "UPDATE line_binds SET menu_id = ? WHERE line_id = ?", bound_id, line);
}
/** 解除了：換回「綁定」那一張。 */
export const hideBoundMenu = async (b: Base, line: string): Promise<void> => {
  if (lineReady(b.env)) await lineCall(b.env, `/user/${encodeURIComponent(line)}/richmenu`, { method: "DELETE" }).catch(() => undefined);
};

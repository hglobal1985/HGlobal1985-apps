/** 後台「LINE」：設定好了沒、下方選單、收件匣的狀況、自動回覆的文字、可以收回幾天。 */
import { type LineAdmin, type LineBindRow, iso, SITES } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows } from "../../kernel/db.ts";
import type { Watch } from "../../kernel/sources.ts";
import { saveSetting } from "../../kernel/setting.ts";
import { personRow } from "../admin/people.ts";
import { skinAt } from "../core/festivals.ts";
import { split } from "./errors.ts";
import { menuRow, menuState, redoMenu } from "./menu.ts";

export async function linePage(c: Ctx): Promise<LineAdmin> {
  const [set, menu, skin, sum] = await Promise.all([
    c.settings("line"), menuRow(c), skinAt(c),
    row<{ bound: number; wait: number; held: number; fail: number }>(
      c.db,
      `SELECT (SELECT COUNT(*) FROM line_binds) AS bound, SUM(state IN ('wait', 'doing')) AS wait, SUM(state = 'hold') AS held, SUM(state = 'fail') AS fail FROM line_inbox WHERE created_at >= ?`, iso(c.ms - 7 * 86_400_000),
    ),
  ]);
  return {
    ready: { id: !!c.env.LINE_BOT_ID, secret: !!c.env.LINE_CHANNEL_SECRET, token: !!c.env.LINE_CHANNEL_ACCESS_TOKEN },
    menu: menuState(menu, skin), bound: sum?.bound ?? 0, inbox: { wait: sum?.wait ?? 0, held: sum?.held ?? 0, fail: sum?.fail ?? 0 }, replies: set.replies, undoDays: set.undoDays,
    hook: `${SITES.learn}/api/v2/line/webhook`,
  };
}
/** 回覆文字整份送來（只存和預設不一樣的）。 */
export async function saveLine(c: Ctx) {
  const { replies, undoDays } = await c.body<{ replies?: unknown; undoDays?: unknown }>();
  const now = await c.settings("line");
  const { undo } = await saveSetting(c, "line", { replies: replies ?? now.replies, undoDays: undoDays ?? now.undoDays }, undefined, "LINE 設定已儲存", "LINE 自動回覆和收回天數");
  return { ...(await linePage(c)), undo };
}
export async function redo(c: Ctx): Promise<LineAdmin> {
  await Promise.all([redoMenu(c), audit(c, "line.menu", "line", "menu", "重新做一次").run()]);
  return linePage(c);
}

/** 誰綁好了（新的在前）：一次 100 位。?q=找名字或編號。 */
export async function bindList(c: Ctx): Promise<{ items: LineBindRow[]; next: string | null }> {
  const after = c.q("after") ?? "";
  const q = c.q("q")?.trim().slice(0, 40);
  const only = q ? JSON.stringify((await c.roster.people({ text: q, limit: 100 })).map((x) => x.id)) : null;
  const list = await rows<{ id: string; lines: number; at: string; files: number }>(
    c.db,
    `SELECT b.member_id AS id, COUNT(*) AS lines, MAX(b.created_at) AS at, (SELECT COUNT(*) FROM locker_files f WHERE f.owner_id = b.member_id AND f.source = 'line' AND f.deleted_at IS NULL) AS files
     FROM line_binds b ${only ? "WHERE b.member_id IN (SELECT value FROM json_each(?2))" : ""} GROUP BY b.member_id HAVING ?1 = '' OR MAX(b.created_at) || b.member_id < ?1 ORDER BY at DESC, id DESC LIMIT 100`,
    after, ...(only ? [only] : []),
  );
  const cards = await c.roster.cards(list.map((x) => x.id));
  const last = list.length === 100 ? list.at(-1)! : null;
  return { items: list.flatMap((x) => { const card = cards.get(x.id); return card ? [{ person: personRow(card), lines: x.lines, at: x.at, files: x.files, locked: card.founder }] : []; }), next: last && last.at + last.id };
}

const WHAT: Record<string, string> = { image: "照片", video: "影片", audio: "音檔" };
/** 主動提醒：LINE 收檔失敗、下方選單沒有更新成功。會員傳來的只有他自己看得到：不寫檔名，寫他收到的那個代號。 */
export const lineWatches: Watch[] = [
  {
    kind: "line", group: "error", label: "LINE 收檔失敗", desc: "傳到官方 LINE 的檔案存不進來，或 LINE 下方選單更新失敗", link: "/admin/line", gapH: 12,
    title: (n) => `LINE 有 ${n} 件異常`,
    run: async (b) => {
      const [bad, menu] = await Promise.all([
        rows<{ id: string; kind: string; note: string }>(b.db, "SELECT message_id AS id, kind, note FROM line_inbox WHERE created_at >= ? AND state = 'fail' AND (note LIKE 'E05|%' OR note LIKE 'E09|%') LIMIT 60", iso(b.ms - 72 * 3600_000)),
        menuRow(b),
      ]);
      return [...bad.map((x) => ({ k: x.id, label: `${WHAT[x.kind] ?? "檔案"} LK-${split(x.note).code}-${x.id.slice(-6)}：${split(x.note).why}`.slice(0, 80) })), ...(menu.error ? [{ k: `menu:${menu.at}`, label: `選單：${menu.error}`.slice(0, 80) }] : [])];
    },
  },
];

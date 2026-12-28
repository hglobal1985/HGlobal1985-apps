/** 匯入：影片播放清單、雲端資料夾、網頁上的檔案，和重複的影片（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { HttpError } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { iso } from "../../shared.ts";
import { type Merge, mergePlays, openPairs, scanDups, undoDup } from "./dups.ts";
import { checkLost, lostTodos } from "./lost.ts";
import { routes, undoOut, undoRemove } from "./routes.ts";
import { BAD, type Raw, nextRun, runSync, trimSync } from "./sync.ts";
import { asSystem } from "./system.ts";
import { tables } from "./tables.ts";

const HOUR = 3600_000;
export const imports: Domain = {
  name: "imports",
  tables,
  routes,
  jobs: {
    "imports.sync": {
      label: "檢查播放清單、雲端資料夾", lane: "heavy", maxTries: 2, minutes: 5,
      run: async (j, { id }: { id: string }) => {
        const r = await row<Raw>(j.db, "SELECT * FROM syncs WHERE id = ?", id);
        if (!r || !r.every) return;
        if (!(await j.catalog()).courses.has(r.course_id)) {
          await run(j.db, "UPDATE syncs SET next_at = ? WHERE id = ?", nextRun(r.every, r.weekday, r.id), id);
          return { note: "這張卡在回收桶裡，先不檢查" };
        }
        try {
          return { note: `加了 ${(await runSync(asSystem(j), id)).added} 筆` };
        } catch (e) {
          if (e instanceof HttpError) return { note: e.message }; // 原因寫在那一份設定上，明天會再試
          throw e;
        }
      },
    },
    "imports.trim": { label: "拿掉不是打勾的檔案類型", lane: "heavy", maxTries: 2, minutes: 5, run: async (j, { id }: { id: string }) => ({ note: `拿掉 ${await trimSync(asSystem(j), id)} 筆` }) },
    "imports.dups": { label: "找重複的影片", lane: "heavy", maxTries: 2, minutes: 5, run: async (j) => { const n = await scanDups(j); return { note: `新的 ${n.fresh} 對、等決定 ${n.open} 對` }; } },
    "imports.lost": { label: "看看影片還在不在", lane: "heavy", maxTries: 2, minutes: 5, run: async (j) => ({ note: await checkLost(j) }) },
    "imports.merge": { label: "合併重複影片的讚和留言", lane: "heavy", maxTries: 5, run: (j, p) => mergePlays(j, p as Merge) },
  },
  crons: [
    {
      // 每一份有自己的時間（凌晨 2～6 點錯開）；一次最多叫醒 2 份，才不會一下子問 YouTube 很多次。
      // 課程在回收桶裡的跳過，時間留著：救回來就接著檢查。
      name: "imports.syncs", label: "自動檢查播放清單、雲端資料夾、網頁檔案", every: "10m",
      run: async (j) => {
        const due = await rows<{ id: string }>(j.db, "SELECT s.id FROM syncs s WHERE s.next_at IS NOT NULL AND s.next_at <= ? AND NOT EXISTS (SELECT 1 FROM courses k WHERE k.id = s.course_id AND k.trashed_at IS NOT NULL) ORDER BY s.next_at LIMIT 2", j.now);
        if (due.length) await run(j.db, "UPDATE syncs SET next_at = ? WHERE id IN (SELECT value FROM json_each(?))", iso(j.ms + 6 * HOUR), JSON.stringify(due.map((r) => r.id)));
        for (const r of due) await enqueue(j, { kind: "imports.sync", key: `sync:${r.id}`, payload: { id: r.id } });
        return { note: `${due.length} 份` };
      },
    },
    { name: "imports.lost", label: "看看影片還在不在（被刪、改成私人）", every: "daily@05:20", run: async (j) => void (await enqueue(j, { kind: "imports.lost", key: "lost", payload: {} })) },
    {
      name: "imports.dups", label: "找重複的影片", every: "daily@04:20",
      run: async (j) => {
        // 卡片永久刪除後，它的匯入設定也跟著收掉。
        await write(j.db, [st(j.db, "DELETE FROM syncs WHERE course_id NOT IN (SELECT id FROM courses)"), st(j.db, "DELETE FROM sync_items WHERE course_id NOT IN (SELECT id FROM courses)")]);
        const n = await scanDups(j);
        return { note: `新的 ${n.fresh} 對、等決定 ${n.open} 對` };
      },
    },
  ],
  todos: [lostTodos],
  undos: { "imports.gone": undoRemove, "imports.out": undoOut, "imports.dup": undoDup },
  watches: [
    {
      kind: "dups", group: "decide", label: "重複的影片", desc: "同一支影片放在兩張卡，或同一個檔案傳了兩次，等你決定留哪一邊", link: "/admin/dups", title: (n) => `有 ${n} 對影片重複了`,
      run: async (b) => (await openPairs(b, await b.catalog())).map((p) => ({ k: p.r.id, label: p.a.title })),
    },
    {
      kind: "syncs", group: "error", label: "匯入讀不到", desc: "播放清單、雲端資料夾、網頁檔案連續三次讀不到（被刪掉、設成私人…）", link: "/admin/imports", title: (n) => `有 ${n} 份匯入讀不到`,
      run: async (b) => (await rows<{ id: string; label: string; url: string; note: string }>(b.db, "SELECT id, label, url, last_note AS note FROM syncs WHERE fails >= ?", BAD)).map((r) => ({ k: r.id, label: `${r.label || r.url}：${r.note}` })),
    },
  ],
};

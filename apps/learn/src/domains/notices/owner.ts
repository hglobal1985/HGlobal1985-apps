/**
 * 主動提醒：有狀況就用站內通知告訴超級管理員，不讓他自己一頁一頁去看。每小時檢查一次（排程 notices.watch）。
 * 要看什麼由各區在 domain.ts 的 watches 登記；這裡只管「什麼時候講、講過了沒有」：
 * - 同一筆只通知一次（owner_alerts 記著 種類＋代號）。額度和失敗好了超過一天又發生，才算新的。
 * - 同一次有好幾種就合成一則。關掉的種類只記不發，之後打開不會一口氣補發。
 * - 查不到（丟錯誤）就保留上次的結果，不可以當成「沒有了」。
 * - 「等你決定」的第一次檢查只記下現有的、不通知：搬家、新上線那天不要一次倒一大堆。數字在「今天」看得到。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, run, st, write } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { logError } from "../../kernel/log.ts";
import { notified } from "../../kernel/notify.ts";
import { holders } from "../../kernel/org.ts";
import { type Watch, watchSources } from "../../kernel/sources.ts";
import { type NoticeType, type WatchItem, clip, iso, sayError } from "../../shared.ts";

const H = 3600_000;
const IN = "(SELECT value FROM json_each(?))";
export const WATCH_LINK = "/admin/watches";
type Hit = { k: string; label: string };
type State = { kind: string; n: number; note: string; off: number; checked_at: string | null; notified_at: string | null };
const stateOf = async (b: Base) => new Map((await rows<State>(b.db, "SELECT kind, n, note, off, checked_at, notified_at FROM owner_watch")).map((r) => [r.kind, r]));

const names = (hits: Hit[]): string => {
  const list = hits.map((h) => h.label).filter(Boolean);
  return list.length ? `${list.slice(0, 5).join("、")}${hits.length > 5 ? `…等 ${hits.length} 筆` : ""}` : "";
};

/** 檢查一輪；force＝不管間隔全部查（後台按「馬上檢查」）、only＝只查這幾種（剛發生的當下）。回通知了幾種。 */
export async function runWatches(b: Base, o: { force?: boolean; only?: string[] } = {}): Promise<number> {
  const now = Date.now();
  const at = iso(now);
  const ago = (h: number) => iso(now - h * H);
  const [state, to] = await Promise.all([stateOf(b), holders(b, ["super_admin"])]);
  const send: { w: Watch; hits: Hit[] }[] = [];
  for (const w of watchSources()) {
    if (o.only && !o.only.includes(w.kind)) continue;
    const s = state.get(w.kind);
    if (!o.force && w.everyH && s?.checked_at && s.checked_at > iso(now - w.everyH * H + 5 * 60_000)) continue;
    let hits: Hit[];
    try {
      hits = [...new Map((await w.run(b)).map((h) => [h.k, { ...h, label: sayError(h.label) }])).values()];
    } catch (e) {
      await logError(b, `主動提醒 ${w.kind}`, e);
      continue;
    }
    await run(b.db, "INSERT INTO owner_watch (kind, n, note, checked_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(kind) DO UPDATE SET n = excluded.n, note = excluded.note, checked_at = excluded.checked_at", w.kind, hits.length, clip(names(hits), 300), at);
    const had = new Map((await rows<{ k: string; seen_at: string }>(b.db, "SELECT k, seen_at FROM owner_alerts WHERE kind = ?", w.kind)).map((r) => [r.k, r.seen_at]));
    if (w.group !== "decide" && had.size) {
      const live = new Set(hits.map((h) => h.k));
      const still = [...live].filter((k) => had.has(k));
      const gone = [...had].filter(([k, seen]) => !live.has(k) && seen < ago(24)).map(([k]) => k);
      await write(b.db, [
        still.length > 0 && st(b.db, `UPDATE owner_alerts SET seen_at = ? WHERE kind = ? AND k IN ${IN}`, at, w.kind, JSON.stringify(still)),
        gone.length > 0 && st(b.db, `DELETE FROM owner_alerts WHERE kind = ? AND k IN ${IN}`, w.kind, JSON.stringify(gone)),
      ]);
      for (const k of gone) had.delete(k);
    }
    const fresh = hits.filter((h) => !had.has(h.k));
    if (!fresh.length || !to.length) continue;
    const quiet = !!s?.off || (w.group === "decide" && !s?.checked_at);
    if (!quiet && w.gapH && s?.notified_at && s.notified_at > ago(w.gapH)) continue; // 剛講過同一種：先不記，時間到了一起講
    // 先記再發：同時有兩輪在跑，只有記到的那一輪會發。
    const mine = new Set((await rows<{ k: string }>(b.db, "INSERT OR IGNORE INTO owner_alerts (kind, k, at, seen_at) SELECT ?1, value, ?2, ?2 FROM json_each(?3) RETURNING k", w.kind, at, JSON.stringify(fresh.map((h) => h.k)))).map((r) => r.k));
    const got = fresh.filter((h) => mine.has(h.k));
    if (got.length && !quiet) send.push({ w, hits: got });
  }
  if (!send.length) return 0;
  const tell = (type: NoticeType, list: typeof send) => {
    const one = list.length === 1 ? list[0]! : null;
    return notified(b, { type, to, title: one ? one.w.title(one.hits.length) : `有 ${list.length} 件事要請你看一下`, body: one ? names(one.hits) || one.w.desc : list.map((x) => `・${x.w.title(x.hits.length)}`).join("\n"), link: one ? one.w.link : WATCH_LINK });
  };
  // 有自己種類的（要寄 Email 的）各自一則，其他的合成一則。
  const plain = send.filter((x) => !x.w.type);
  const all = [...(plain.length ? [tell("watch", plain)] : []), ...send.flatMap((x) => (x.w.type ? [tell(x.w.type, [x])] : []))];
  try {
    await write(b.db, [...all.flatMap((n) => n.list), st(b.db, `UPDATE owner_watch SET notified_at = ? WHERE kind IN ${IN}`, at, JSON.stringify(send.map((x) => x.w.kind)))]);
  } catch (e) {
    // 沒發成功：剛記的拿掉，下一輪再發。
    await write(b.db, send.map((x) => st(b.db, `DELETE FROM owner_alerts WHERE kind = ? AND k IN ${IN}`, x.w.kind, JSON.stringify(x.hits.map((h) => h.k)))));
    throw e;
  }
  for (const n of all) await n.wake();
  return send.length;
}
/** 每一種現在有幾筆（管理中心「今天」和「主動提醒」頁）。 */
export async function watchList(b: Base): Promise<WatchItem[]> {
  const state = await stateOf(b);
  return watchSources().map((w) => {
    const s = state.get(w.kind);
    return { kind: w.kind, group: w.group, label: w.label, desc: w.desc, link: w.link, n: s?.n ?? 0, note: sayError(s?.note ?? ""), off: s?.off === 1, checkedAt: s?.checked_at ?? null, ...(w.fix ? { fix: w.fix.label } : {}) };
  });
}
/** POST /admin/watches/:kind/fix：一鍵處理，做完先歸零。 */
export async function fixWatch(c: Ctx, kind: string): Promise<{ note: string }> {
  const w = watchSources().find((x) => x.kind === kind);
  if (!w?.fix) return notFound("這一種提醒");
  const note = await w.fix.run(c);
  await run(c.db, "UPDATE owner_watch SET n = 0, note = '' WHERE kind = ?", kind);
  return { note };
}
export const setWatch = (b: Base, kind: string, off: boolean) => st(b.db, "INSERT INTO owner_watch (kind, off) VALUES (?1, ?2) ON CONFLICT(kind) DO UPDATE SET off = excluded.off", kind, +off);
/** 24 小時內累計 least 次以上的失敗（recordIncident 記的）。 */
export async function incidents(b: Base, kind: string, least: number): Promise<Hit[]> {
  const [r] = await rows<{ note: string; n: number }>(b.db, "SELECT note, n FROM owner_incidents WHERE kind = ? AND at > ?", kind, iso(Date.now() - 24 * H));
  return r && r.n >= least ? [{ k: "now", label: r.note }] : [];
}

/** 這一區自己要看的三種。 */
export const watches: Watch[] = [
  { kind: "email", group: "error", label: "通知信寄不出去", desc: "24 小時內有 3 封以上沒寄成功", link: "/admin/notices", title: () => "通知信寄不出去", run: (b) => incidents(b, "email", 3) },
  {
    kind: "push", group: "error", label: "手機通知送不出去", desc: "24 小時內送了 10 次以上，三成以上沒送到", link: "/admin/notices", title: () => "手機通知有很多沒送到",
    run: async (b) => {
      const [r] = await rows<{ n: number; bad: number }>(b.events, "SELECT COUNT(*) AS n, COALESCE(SUM(result = 'fail'), 0) AS bad FROM push_log WHERE at > ?", iso(Date.now() - 24 * H));
      return r && r.n >= 10 && r.bad / r.n > 0.3 ? [{ k: "now", label: `${r.n} 次裡有 ${r.bad} 次沒送到` }] : [];
    },
  },
  {
    kind: "weekly-report", group: "error", label: "每週學習報告沒寄完", desc: "寄了超過一天還沒寄完，或兩成以上寄失敗", link: "/admin/notices", title: () => "每週學習報告沒有寄完",
    run: async (b) => {
      const [r] = await rows<{ m: string | null; n: number; wait: number; bad: number; first: string | null }>(b.db, "SELECT week AS m, COUNT(*) AS n, COALESCE(SUM(state = 'wait'), 0) AS wait, COALESCE(SUM(state = 'fail'), 0) AS bad, MIN(sent_at) AS first FROM weekly_reports WHERE week = (SELECT MAX(week) FROM weekly_reports)");
      if (!r?.m || !r.first) return [];
      const late = r.wait > 0 && r.first < iso(Date.now() - 24 * H) && r.first > iso(Date.now() - 4 * 24 * H);
      return late || (r.n >= 10 && r.bad / r.n > 0.2) ? [{ k: r.m, label: `${Number(r.m.slice(5, 7))} 月 ${Number(r.m.slice(8))} 日那一週的報告：${late ? `還有 ${r.wait} 封沒寄` : `${r.bad} 封寄不出去`}` }] : [];
    },
  },
];

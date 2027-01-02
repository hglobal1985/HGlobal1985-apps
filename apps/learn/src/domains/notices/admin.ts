/** 後台：通知怎麼響、要不要寄信、送達狀況、每週學習報告、課表上傳提醒。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import type { Routes } from "../../kernel/router.ts";
import { get, post, put } from "../../kernel/router.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import { KINDS, NOTICE_TYPES, type MemberKind, type NoticeAdmin, type NoticeHealth, type NoticeRuleRow, type NoticeRules, type ScheduleRemindAdmin, iso, mailOf, noticeDef } from "../../shared.ts";
import { skinSeen } from "../core/festivals.ts";
import { mailLog, mailsOf, sendMail } from "./mail.ts";
import { fixWatch, runWatches, setWatch, watchList } from "./owner.ts";
import { vendorOf } from "./push.ts";
import { remindMonth, remindSchedules, schedulesMissing } from "./remind.ts";
import { askLater, skipMonth } from "./sched-todo.ts";
import { weeklyPreview, weeklyState } from "./weekly.ts";

/** 每一種通知現在怎麼響、寄不寄信（後台沒改過＝預設）。 */
export function ruleRows(r: Pick<NoticeRules, "push" | "mail">): NoticeRuleRow[] {
  return Object.keys(NOTICE_TYPES).flatMap((type) => {
    const d = noticeDef(type)!;
    if (d.old) return [];
    return [{ type, label: d.label, desc: d.desc ?? "", group: d.group, staff: !!d.staff, push: d.push === "none" ? "none" : (r.push[type] ?? d.push), mail: r.mail[type] ?? mailOf(d), fixed: d.push === "none" }];
  });
}
/** 最近 7 天送得到、送不到的狀況。 */
async function health(c: Ctx): Promise<NoticeHealth> {
  const since = iso(Date.parse(c.now) - 7 * 86_400_000);
  const [sum, devices, days, sent, mails] = await Promise.all([
    row<{ n: number; m: number }>(c.db, "SELECT COUNT(*) AS n, COUNT(DISTINCT member_id) AS m FROM push_devices"),
    rows<{ host: string; n: number }>(c.db, "SELECT substr(endpoint, 1, instr(substr(endpoint, 9), '/') + 8) AS host, COUNT(*) AS n FROM push_devices GROUP BY host"),
    rows<{ day: string; ok: number; fail: number; gone: number }>(c.events, "SELECT date(at, '+8 hours') AS day, SUM(result = 'ok') AS ok, SUM(result = 'fail') AS fail, SUM(result = 'gone') AS gone FROM push_log WHERE at >= ? GROUP BY day ORDER BY day DESC", since),
    rows<{ vendor: string; ok: number; fail: number }>(c.events, "SELECT vendor, SUM(result = 'ok') AS ok, SUM(result = 'fail') AS fail FROM push_log WHERE at >= ? GROUP BY vendor", since),
    rows<{ kind: string; ok: number; fail: number }>(c.events, "SELECT kind, SUM(CASE WHEN result = 'ok' THEN n ELSE 0 END) AS ok, SUM(CASE WHEN result = 'ok' THEN 0 ELSE n END) AS fail FROM mail_log WHERE at >= ? GROUP BY kind", since),
  ]);
  const own = new Map<string, number>();
  for (const d of devices) own.set(vendorOf(d.host), (own.get(vendorOf(d.host)) ?? 0) + d.n);
  const vendors = [...new Set([...own.keys(), ...sent.map((x) => x.vendor)])].map((vendor) => {
    const s = sent.find((x) => x.vendor === vendor);
    return { vendor, devices: own.get(vendor) ?? 0, ok: s?.ok ?? 0, fail: s?.fail ?? 0 };
  });
  return { people: sum?.m ?? 0, devices: sum?.n ?? 0, days, vendors: vendors.sort((a, b) => b.devices - a.devices), mails };
}
async function page(c: Ctx): Promise<NoticeAdmin> {
  const [s, h, weekly] = await Promise.all([loadSetting(c, "notices"), health(c), weeklyState(c)]);
  return { rules: s.value, ver: s.ver, rows: ruleRows(s.value), health: h, weekly };
}

const monthOf = (c: Ctx): string | undefined => {
  const m = c.q("month");
  return m && /^20\d\d-(0[1-9]|1[0-2])$/.test(m) ? m : undefined;
};
const kindOf = (c: Ctx): MemberKind | undefined => KINDS.find((k) => k === c.q("kind"));
const weekOf = (c: Ctx): string | undefined => {
  const w = c.q("week");
  return w && /^20\d\d-\d\d-\d\d$/.test(w) && !Number.isNaN(Date.parse(w)) ? w : undefined;
};
/** 用自己的資料做一封給自己看；kind＝看看別種身分的推薦有什麼不同。 */
async function preview(c: Ctx) {
  const m = (await weeklyPreview(c, c.self.id, { week: weekOf(c), kind: kindOf(c), skin: await skinSeen(c) })) ?? fail(503, "busy", "現在讀不到你的資料，請稍後再試");
  return { subject: m.subject, html: m.html };
}
async function mailMe(c: Ctx): Promise<{ ok: true }> {
  const me = c.self.id;
  const [m, to] = await Promise.all([weeklyPreview(c, me, { week: weekOf(c), kind: kindOf(c) }), mailsOf(c, [me])]);
  if (!m || !to) return fail(503, "busy", "現在讀不到你的資料，請稍後再試");
  const address = to.get(me) ?? fail(400, "no_email", "你還沒有填聯絡信箱，請先到「會員資料」填好");
  const r = await sendMail(c, address, m);
  c.after(mailLog(c, me, "weekly", r).run(), "寄信紀錄");
  return r === "ok" ? { ok: true } : fail(502, "mail_failed", r === "full" ? "今天能寄的信已經用完，請明天再試" : "信沒有寄出去，請稍後再試");
}

const scheduleMonth = (c: Ctx, target: "this" | "next") => monthOf(c) ?? remindMonth({ target }, Date.parse(c.now));
async function schedule(c: Ctx): Promise<ScheduleRemindAdmin> {
  const s = await loadSetting(c, "schedule_remind");
  const month = scheduleMonth(c, s.value.target);
  return { value: s.value, ver: s.ver, month, missing: await schedulesMissing(c, month) };
}
type Change = { change?: unknown; ver?: number };

export const adminRoutes: Routes = [
  get("/admin/notices", "page:notices", page),
  put("/admin/notices", "page:notices", async (c) => {
    const b = await c.body<Change>();
    const s = await saveSetting(c, "notices", b.change, b.ver, "已改通知設定");
    return { rules: s.value, ver: s.ver, rows: ruleRows(s.value), undo: s.undo };
  }),
  get("/admin/notices/weekly", "page:notices", preview),
  post("/admin/notices/weekly", "page:notices", mailMe),
  post("/admin/watches/:kind/fix", "page:watches", async (c) => fixWatch(c, c.params.kind!)),
  get("/admin/watches", "page:watches", async (c) => ({ items: await watchList(c) })),
  put("/admin/watches", "page:watches", async (c) => {
    const b = await c.body<{ kind?: string; off?: boolean }>();
    const known = (await watchList(c)).some((x) => x.kind === b.kind) || fail(404, "not_found", "沒有這一種提醒");
    if (known) await setWatch(c, b.kind!, !!b.off).run();
    return { items: await watchList(c) };
  }),
  /** 馬上檢查一次（平常每小時自己檢查）。 */
  post("/admin/watches", "page:watches", async (c) => {
    const told = await runWatches(c, { force: true });
    return { told, items: await watchList(c) };
  }),
  get("/admin/schedule-remind", "page:schedule-remind", schedule),
  put("/admin/schedule-remind", "page:schedule-remind", async (c) => {
    const b = await c.body<Change>();
    const s = await saveSetting(c, "schedule_remind", b.change, b.ver, "已改課表提醒");
    return { value: s.value, ver: s.ver, undo: s.undo };
  }),
  /** 現在就提醒一次還沒上傳的中心。 */
  post("/admin/schedule-remind", "page:schedule-remind", async (c) => {
    const ym = scheduleMonth(c, (await c.settings("schedule_remind")).target);
    const out = await remindSchedules(c, ym);
    await askLater(c, ym);
    return out;
  }),
  post("/admin/schedule-remind/skip", "page:schedule-remind", skipMonth),
];

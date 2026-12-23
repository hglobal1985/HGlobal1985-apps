/**
 * 行動大學 API 路由：手機推播（我的裝置、測試、自動重新登記）、新消息小查詢、信件的退訂與回到 App、後台送達狀況與每月報告（杜杜龍 2026-12-23）。
 * 規則見 docs/rules/notices.md。送出的程式在 push.ts／email.ts，每月報告在 core/monthly-report.ts。
 */
import type { Handler } from "../api-core.ts";
import type { NoticeHealth, NoticePulse, PushDevice, PushTestResult, RecWho } from "../contract.ts";
import { isNoticeType, REC_WHO, UPGRADING_MSG } from "../contract.ts";
import { fail, readJson, requireMember, requireSuperAdmin } from "../core/base.ts";
import { noticeScope } from "../core/keywords.ts";
import { mailGo, setMonthlyByToken, tokenKnown } from "../core/mail-prefs.ts";
import { monthlyMail, monthlyPreview, monthlyStatus, prevMonth } from "../core/monthly-report.ts";
import { contactEmail, lookupContactEmails } from "../central.ts";
import { esc, mailButton, mailFrame, logMail, sendMail, SITE } from "../email.ts";
import { deviceId, deviceName, pushToMember, vapidPublicKey, vendorOf } from "../push.ts";

type SubBody = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
/** 瀏覽器交來的推播登記資料；格式不對就擋下。 */
function subOf(body: SubBody | null | undefined): { endpoint: string; p256dh: string; auth: string } {
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  const p256dh = typeof body?.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const auth = typeof body?.keys?.auth === "string" ? body.keys.auth : "";
  let ok = false;
  try {
    ok = new URL(endpoint).protocol === "https:" && endpoint.length < 1000 && /^[A-Za-z0-9_-]{80,100}$/.test(p256dh) && /^[A-Za-z0-9_-]{16,30}$/.test(auth);
  } catch {
    ok = false;
  }
  return ok ? { endpoint, p256dh, auth } : fail(400, "invalid_subscription", "推播訂閱資料不正確，請重新開啟推播");
}

const reasonOf = (r: string, status: number): string =>
  r === "ok" ? "" : r === "gone" ? "這支裝置的通知已經失效，請在那支裝置重新打開 App" : r === "retry" ? "手機的通知服務暫時忙碌，請稍後再試" : `送不進這支裝置，請在那支裝置把通知開關關掉再打開${status ? `（代碼 ${status}）` : ""}`;

const page = (inner: string, status = 200) =>
  new Response(mailFrame(`<div style="background:#ffffff;border:1px solid #e3e0d5;border-radius:16px;padding:24px 20px">${inner}</div>`, ""), { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
const title = (t: string, sub: string) => `<div style="font-size:21px;line-height:1.5;font-weight:800">${esc(t)}</div><div style="font-size:16px;line-height:1.7;color:#55605a;margin:8px 0 18px">${esc(sub)}</div>`;
const postBtn = (token: string, on: boolean, label: string) =>
  `<form method="post" action="/api/v2/mail/unsub?t=${token}${on ? "&on=1" : ""}" style="margin:0"><input type="hidden" name="page" value="1"><button type="submit" style="border:0;background:${on ? "#0c603c" : "#b3372f"};color:#fff;font-weight:700;font-size:17px;padding:14px 24px;border-radius:12px;width:100%">${label}</button></form>`;

export const notifyRoutes: [string, RegExp, Handler][] = [
  // 手機推播：瀏覽器訂閱用的公鑰；沒設定金鑰時 publicKey 為 null（畫面顯示「尚未開放」）。
  ["GET", /^\/push\/key$/, async (ctx) => ({ publicKey: vapidPublicKey(ctx.env) })],
  [
    "POST",
    /^\/push\/subscribe$/,
    async (ctx) => {
      // 開啟通知、每次打開 App 自動重新登記都走這裡：同一支裝置只有一筆，歸「現在登入的人」。
      const s = requireMember(ctx);
      const sub = subOf(await readJson<SubBody>(ctx.req));
      // 推播服務說過這個登記已經失效（手機自己還以為有效）：請手機換一個新的再登記，不然永遠送不到。
      const gone = await ctx.db.prepare("SELECT 1 AS x FROM push_log WHERE device = ? AND result = 'gone' LIMIT 1").bind(await deviceId(sub.endpoint)).first();
      if (gone) return { ok: false, dead: true };
      await ctx.db
        .prepare(
          `INSERT INTO push_subscriptions (endpoint, member_sub, p256dh, auth, role, roles, center_key, user_agent, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(endpoint) DO UPDATE SET member_sub = excluded.member_sub, p256dh = excluded.p256dh, auth = excluded.auth, role = excluded.role, roles = excluded.roles, center_key = excluded.center_key, user_agent = excluded.user_agent, seen_at = excluded.seen_at, failures = 0`,
        )
        .bind(sub.endpoint, s.sub, sub.p256dh, sub.auth, s.role, s.roles.join(","), s.center?.key ?? null, (ctx.req.headers.get("user-agent") ?? "").slice(0, 200), new Date().toISOString())
        .run();
      return { ok: true, dead: false };
    },
  ],
  [
    "POST",
    /^\/push\/renew$/,
    async (ctx) => {
      // 手機自己把推播網址換掉了（背景程式 sw.js 的 pushsubscriptionchange）：這時 App 沒有開著、拿不到登入，用「知道舊網址」當作證明，
      // 只能把同一筆登記換成新的，不能新增、也不會換人。
      const b = await readJson<{ old?: unknown; sub?: SubBody }>(ctx.req);
      const old = typeof b.old === "string" ? b.old : "";
      const sub = subOf(b.sub);
      const row = old ? await ctx.db.prepare("SELECT member_sub AS s FROM push_subscriptions WHERE endpoint = ?").bind(old).first<{ s: string }>() : null;
      if (!row) return { ok: false };
      const at = new Date().toISOString();
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1 AND endpoint <> ?2").bind(sub.endpoint, old),
        ctx.db.prepare("UPDATE push_subscriptions SET endpoint = ?, p256dh = ?, auth = ?, seen_at = ?, failures = 0 WHERE endpoint = ?").bind(sub.endpoint, sub.p256dh, sub.auth, at, old),
      ]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/push\/unsubscribe$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const body = await readJson<{ endpoint?: unknown }>(ctx.req);
      if (typeof body.endpoint === "string") await ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND member_sub = ?").bind(body.endpoint, s.sub).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/push\/devices$/,
    async (ctx): Promise<PushDevice[]> => {
      const s = requireMember(ctx);
      const { results } = await ctx.db
        .prepare("SELECT endpoint, user_agent, created_at, last_ok_at, failures FROM push_subscriptions WHERE member_sub = ? ORDER BY COALESCE(seen_at, created_at) DESC LIMIT 20")
        .bind(s.sub)
        .all<{ endpoint: string; user_agent: string; created_at: string; last_ok_at: string | null; failures: number }>();
      return Promise.all(results.map(async (r) => ({ id: await deviceId(r.endpoint), name: deviceName(r.user_agent), createdAt: r.created_at, lastOkAt: r.last_ok_at, failures: r.failures })));
    },
  ],
  [
    "DELETE",
    /^\/push\/devices\/([a-f0-9]{16})$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT endpoint FROM push_subscriptions WHERE member_sub = ?").bind(s.sub).all<{ endpoint: string }>();
      for (const r of results) if ((await deviceId(r.endpoint)) === id) await ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND member_sub = ?").bind(r.endpoint, s.sub).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/push\/test$/,
    async (ctx): Promise<PushTestResult> => {
      // 「傳一則測試通知給我」：當場送到自己的每一支裝置，回報每一支真正的結果（以前只算有幾支裝置，沒送到也說「已送出」）。不留站內通知。
      const s = requireMember(ctx);
      const r = await pushToMember(ctx.env, s.sub, { title: "測試通知", body: "看到這則，就代表這支裝置收得到通知。", link: "/settings/notifications", id: `test-${Date.now()}` }, { kind: "test" });
      return { devices: r.devices, ok: r.ok, results: await Promise.all(r.each.map(async (x) => ({ id: await deviceId(x.endpoint), name: deviceName(x.ua), ok: x.r === "ok", reason: reasonOf(x.r, x.status) }))) };
    },
  ],
  [
    "GET",
    /^\/notifications\/pulse$/,
    async (ctx): Promise<NoticePulse> => {
      // App 開著時每分鐘問一次：未讀幾則、最新的是哪一則（上方橫幅、未讀數字、主畫面圖示的紅點）。
      // last 連「有新的待辦」也算（審核人員開著 App 時要跳得出來）；未讀數 n 和通知清單同一個範圍、不含待辦。
      const s = requireMember(ctx);
      const n = noticeScope(s);
      const [c, x] = await Promise.all([
        ctx.db.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL AND ${n.sql}`).bind(...n.args).first<{ n: number }>(),
        ctx.db.prepare(`SELECT id, type, title, body, link, created_at AS at FROM notifications WHERE read_at IS NULL AND recipient_sub = ? ORDER BY created_at DESC LIMIT 1`).bind(s.sub).first<{ id: string; type: string; title: string; body: string; link: string; at: string }>(),
      ]);
      return { n: c?.n ?? 0, last: x ? { ...x, type: isNoticeType(x.type) ? x.type : "system" } : null };
    },
  ],

  [
    "POST",
    /^\/notifications\/read-many$/,
    async (ctx) => {
      // 打開「AI助理」時把看到的幾則一次標成已讀（以前一則送一個請求，幾十則就送幾十個）。
      const n = noticeScope(requireMember(ctx));
      const b = await readJson<{ ids?: unknown }>(ctx.req);
      const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 300) : [];
      if (ids.length) await ctx.db.prepare(`UPDATE notifications SET read_at = ? WHERE read_at IS NULL AND id IN (SELECT value FROM json_each(?)) AND ${n.sql}`).bind(new Date().toISOString(), JSON.stringify(ids), ...n.args).run();
      return { ok: true };
    },
  ],

  // ---------- 信件：取消每月學習報告、從信裡點回 App（都不用登入） ----------
  [
    "GET",
    /^\/mail\/unsub$/,
    async (ctx) => {
      // 只顯示按鈕、不直接取消：很多信箱會自動先打開信裡的每個連結檢查，直接取消會變成「沒按也被取消」。
      const t = ctx.url.searchParams.get("t") ?? "";
      const p = await tokenKnown(ctx.db, t);
      if (!p) return page(`${title("這個連結已經失效", "請登入行動大學，到「設定 › 通知設定」開關每月學習報告。")}${mailButton("打開通知設定", `${SITE}/settings/notifications`)}`, 404);
      return page(p.monthly ? `${title("不想再收到每月學習報告嗎？", "取消後只停這一封，其他通知不受影響。隨時可以再打開。")}${postBtn(t, false, "取消每月學習報告")}` : `${title("你已經取消每月學習報告", "想再收到的話，按下面的按鈕。")}${postBtn(t, true, "重新開始收")}`);
    },
  ],
  [
    "POST",
    /^\/mail\/unsub$/,
    async (ctx) => {
      // 信箱上方自己的「取消訂閱」鈕（一鍵退訂標準 RFC 8058）與上面那一頁的按鈕都送到這裡。
      const t = ctx.url.searchParams.get("t") ?? "";
      const on = ctx.url.searchParams.get("on") === "1";
      if (!(await setMonthlyByToken(ctx.db, t, on))) return page(title("這個連結已經失效", "請登入行動大學，到「設定 › 通知設定」開關每月學習報告。"), 404);
      return page(on ? `${title("已經重新打開", "下個月初會再寄學習報告給你。")}${mailButton("打開行動大學", `${SITE}/`)}` : `${title("已經取消每月學習報告", "不會再寄了。按錯了可以馬上打開。")}${postBtn(t, true, "重新開始收")}`);
    },
  ],
  [
    "GET",
    /^\/mail\/go$/,
    async (ctx) => {
      const q = ctx.url.searchParams;
      const to = await mailGo(ctx.db, q.get("t") ?? "", q.get("m") ?? "", q.get("to") ?? "/");
      return new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    },
  ],

  // ---------- 後台（通知寄送設定） ----------
  [
    "GET",
    /^\/admin\/notice-health$/,
    async (ctx): Promise<NoticeHealth> => {
      requireSuperAdmin(ctx);
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const all = async <T>(sql: string, ...v: unknown[]) => (await ctx.db.prepare(sql).bind(...v).all<T>()).results;
      const [m, d, days, vend, dev, mails] = await Promise.all([
        ctx.db.prepare("SELECT COUNT(*) AS n FROM member_contacts WHERE member_sub NOT LIKE 'demo-%'").first<{ n: number }>(),
        ctx.db.prepare("SELECT COUNT(*) AS n, COUNT(DISTINCT member_sub) AS m FROM push_subscriptions").first<{ n: number; m: number }>(),
        all<{ day: string; ok: number; fail: number; gone: number }>("SELECT date(at, '+8 hours') AS day, SUM(result = 'ok') AS ok, SUM(result = 'fail') AS fail, SUM(result = 'gone') AS gone FROM push_log WHERE at >= ? GROUP BY 1 ORDER BY 1 DESC", since),
        all<{ vendor: string; ok: number; fail: number }>("SELECT vendor, SUM(result = 'ok') AS ok, SUM(result = 'fail') AS fail FROM push_log WHERE at >= ? GROUP BY 1", since),
        all<{ endpoint: string }>("SELECT endpoint FROM push_subscriptions LIMIT 50000"),
        all<{ kind: string; ok: number; fail: number }>("SELECT kind, SUM(result = 'ok') AS ok, SUM(result = 'fail') AS fail FROM mail_log WHERE at >= ? GROUP BY 1", since),
      ]);
      const devN = new Map<string, number>();
      for (const x of dev) devN.set(vendorOf(x.endpoint), (devN.get(vendorOf(x.endpoint)) ?? 0) + 1);
      const vendors = [...new Set([...devN.keys(), ...vend.map((v) => v.vendor)])].map((v) => ({ vendor: v, devices: devN.get(v) ?? 0, ok: vend.find((x) => x.vendor === v)?.ok ?? 0, fail: vend.find((x) => x.vendor === v)?.fail ?? 0 }));
      return { members: m?.n ?? 0, withDevice: d?.m ?? 0, devices: d?.n ?? 0, days, vendors: vendors.sort((a, b) => b.devices - a.devices), mails };
    },
  ],
  ["GET", /^\/admin\/monthly-report$/, async (ctx) => (requireSuperAdmin(ctx), monthlyStatus(ctx.db))],
  [
    "GET",
    /^\/admin\/monthly-report\/preview$/,
    // 用自己的資料做一份給自己看；who＝換成別種身分看推薦有什麼不同；month 沒給＝上個月
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const mail = monthlyMail(await monthlyPreview(ctx.env, s.sub, monthOf(ctx.url), whoOf(ctx.url)), "");
      return { subject: mail.subject, html: mail.html };
    },
  ],
  [
    "POST",
    /^\/admin\/monthly-report\/test$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const mail = monthlyMail(await monthlyPreview(ctx.env, s.sub, monthOf(ctx.url), whoOf(ctx.url)), "");
      let busy = false;
      const to = (await lookupContactEmails(ctx.env.CENTRAL_SERVICE_SECRET, [s.sub], "course_notice", () => void (busy = true))).get(s.sub) ?? (s.kind === "central" ? await contactEmail(s.sub, s.token) : null);
      if (!to) return busy ? fail(503, "identity_busy", UPGRADING_MSG) : fail(400, "no_email", "你還沒有填聯絡信箱，請先到「通知設定」填好");
      const r = await sendMail(ctx.env, to, mail);
      await logMail(ctx.db, s.sub, "monthly", r);
      if (r !== "ok") return fail(502, "mail_failed", "信沒有寄出去，請稍後再試");
      return { ok: true };
    },
  ],
];

const monthOf = (url: URL): string => {
  const m = url.searchParams.get("month") ?? "";
  return /^20\d\d-(0[1-9]|1[0-2])$/.test(m) ? m : prevMonth(new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7));
};
const whoOf = (url: URL): RecWho | undefined => REC_WHO.find((w) => w.key === url.searchParams.get("who"))?.key;

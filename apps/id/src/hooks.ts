/**
 * 舊接法的通知送件（繳作業在用）：有會員資料改變、刪除、合併時，通知用過那款 App 的網站。
 * 內容只有會員編號和「改了哪幾欄」，沒有值；App 自己再來查。沒收到就隔 1 分、5 分、30 分、2 小時、6 小時、24 小時再送，七次都不成功就算了。
 */
import { type App, type AppRow, appsOf } from "./apps.ts";
import type { Ctx } from "./env.ts";
import { base64url, hmac, hmacHex, randomToken, utf8 } from "./lib/crypto.ts";
import { batch, rows, st } from "./lib/db.ts";
import { fail } from "./lib/errors.ts";
import { taipeiIso } from "./lib/when.ts";

const WAIT = [60, 300, 1800, 7200, 21_600, 86_400];
const TIMEOUT = 5000;
type HookRow = { id: string; app: string; member_id: string; type: string; fields_json: string | null; detail_json: string | null; tries: number; created_at: string };

/** 這款 App 的簽章鑰匙：由總鑰匙算出來，不用另外存。app 給 "app-bridge" 是大家共用的那一把。 */
export async function appSecret(c: Ctx, app: string, ver: number): Promise<string> {
  const master = c.env.WEBHOOK_SIGNING_KEY ?? fail(503, "server_error", "會員中心還沒有設定通知用的鑰匙");
  return base64url(await hmac(utf8(master), app === "app-bridge" ? `app-bridge:${ver}` : `webhook:${app}:${ver}`));
}
/** 鍵的順序也照舊：App 用整串文字驗簽章。 */
function bodyOf(h: HookRow): string {
  const body: Record<string, unknown> = { id: h.id, type: h.type, created_at: taipeiIso(h.created_at), app_id: h.app, member_id: h.member_id };
  if (h.fields_json) body.fields = JSON.parse(h.fields_json);
  if (h.detail_json) Object.assign(body, h.type === "member.merged" ? JSON.parse(h.detail_json) : { detail: JSON.parse(h.detail_json) });
  return JSON.stringify(body);
}
async function post(c: Ctx, app: Pick<AppRow, "id" | "hook_url" | "hook_ver">, h: HookRow): Promise<{ ok: boolean; status: number | null; why?: string }> {
  const body = bodyOf(h);
  const at = Math.floor(c.now.getTime() / 1000);
  try {
    const r = await c.fetch(app.hook_url!, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT), body,
      headers: { "content-type": "application/json", "user-agent": "HGlobal-ID-Webhook/1", "x-hg-event-id": h.id, "x-hg-timestamp": String(at), "x-hg-attempt": String(h.tries + 1), "x-hg-signature": `v1=${await hmacHex(await appSecret(c, app.id, app.hook_ver), `${at}.${body}`)}` },
    });
    await r.body?.cancel();
    return r.ok ? { ok: true, status: r.status } : { ok: false, status: r.status, why: `對方回了 ${r.status}` };
  } catch {
    return { ok: false, status: null, why: "連不上" };
  }
}
/** 送一則測試，看對方收不收得到。 */
export const sendTest = (c: Ctx, app: App): Promise<{ ok: boolean; status: number | null; why?: string }> =>
  post(c, app, { id: `evt_${randomToken().replace(/[^a-z0-9]/gi, "").slice(0, 32).toLowerCase()}`, app: app.id, member_id: "test", type: "webhook.test", fields_json: null, detail_json: null, tries: 0, created_at: c.at });

/** 每分鐘：把該送的送出去。一次最多 60 則，同一款 App 連續三次連不上，這一輪就不再試它。 */
export async function sendHooks(c: Ctx, limit = 60): Promise<{ sent: number; failed: number }> {
  const [due, apps] = await Promise.all([
    rows<HookRow>(c.roster, "SELECT id, app, member_id, type, fields_json, detail_json, tries, created_at FROM hooks WHERE state = 'waiting' AND next_at <= ? ORDER BY next_at LIMIT ?", c.at, limit),
    appsOf(c),
  ]);
  let [sent, failed] = [0, 0];
  const down = new Map<string, number>();
  for (const h of due) {
    const app = apps.get(h.app);
    if (!app?.hook_url || app.hook_on !== 1 || app.state === "off") {
      await batch(c.roster, [st("DELETE FROM hooks WHERE id = ?", h.id)]);
      continue;
    }
    if ((down.get(h.app) ?? 0) >= 3) continue;
    const r = await post(c, app, h);
    if (r.ok) sent++;
    else (failed++, r.status === null && down.set(h.app, (down.get(h.app) ?? 0) + 1));
    const wait = WAIT[h.tries];
    await batch(c.roster, [
      st("UPDATE hooks SET state = ?, tries = tries + 1, next_at = ?, last_at = ?, last_status = ?, last_error = ? WHERE id = ?", r.ok ? "sent" : wait ? "waiting" : "failed", new Date(c.now.getTime() + (wait ?? 0) * 1000).toISOString(), c.at, r.status, r.why ?? null, h.id),
    ]);
  }
  return { sent, failed };
}

/**
 * 手機通知的登記：打開、換網址、一台一台移除、傳一則測試。
 * 同一支手機只有一筆，永遠歸「現在登入的人」。推播網址等於鑰匙，畫面只拿得到它的雜湊（deviceId），拿不到網址本身。
 */
import { awayOf } from "../../kernel/away.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, run, st, write } from "../../kernel/db.ts";
import { fail, json } from "../../kernel/http.ts";
import { publicUrl } from "../../kernel/webpage.ts";
import { type PushDevice, type PushTest, iso } from "../../shared.ts";
import { deviceId, deviceName, pushTo } from "./push.ts";

/** 一個人最多留幾台；超過就拿掉最久沒打開的。 */
const MAX = 20;
type Sub = { endpoint: string; p256dh: string; auth: string };

export function cleanSub(v: unknown): Sub {
  const b = (v ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const { p256dh, auth } = b.keys ?? {};
  // 這個網址之後由伺服器去連，所以和別的外部網址一樣，只收公開的網站。
  const ok = typeof b.endpoint === "string" && b.endpoint.startsWith("https://") && b.endpoint.length < 1000 && !!publicUrl(b.endpoint) && typeof p256dh === "string" && /^[A-Za-z0-9_-]{80,100}$/.test(p256dh) && typeof auth === "string" && /^[A-Za-z0-9_-]{16,30}$/.test(auth);
  return ok ? { endpoint: b.endpoint as string, p256dh: p256dh as string, auth: auth as string } : fail(400, "bad_subscription", "訂閱資料格式不正確");
}
/**
 * 登記這一台。dead＝推播服務說過這個網址已經作廢：請畫面換一個新的再登記一次，不然會一直以為開著、其實收不到。
 */
export async function saveDevice(c: Ctx, v: unknown): Promise<{ ok: boolean; dead: boolean; id: string }> {
  const s = cleanSub(v);
  const id = await deviceId(s.endpoint);
  const gone = await rows(c.events, "SELECT 1 FROM push_log WHERE device = ? AND result = 'gone' LIMIT 1", id);
  if (gone.length) {
    await run(c.db, "DELETE FROM push_devices WHERE endpoint = ?", s.endpoint);
    return { ok: false, dead: true, id };
  }
  const me = c.self.id;
  await write(c.db, [
    st(
      c.db,
      `INSERT INTO push_devices (endpoint, id, member_id, p256dh, auth, ua, seen_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, seen_at = excluded.seen_at`,
      s.endpoint, id, me, s.p256dh, s.auth, (c.req.headers.get("user-agent") ?? "").slice(0, 300), c.now,
    ),
    st(c.db, "DELETE FROM push_devices WHERE member_id = ?1 AND endpoint NOT IN (SELECT endpoint FROM push_devices WHERE member_id = ?1 ORDER BY seen_at DESC LIMIT ?2)", me, MAX),
  ]);
  return { ok: true, dead: false, id };
}
/**
 * 手機自己把推播網址換掉了（背景程式發現的）：這時 App 沒有開著、拿不到登入，用「知道舊網址」當作證明，
 * 只能把同一筆換成新的，不能新增、也不會換人。認不出來就安靜回 204，不說原因。
 */
export async function renewDevice(c: Ctx): Promise<Response> {
  const quiet = () => new Response(null, { status: 204 });
  const b = await c.body<{ old?: unknown; sub?: unknown }>().catch(() => ({}) as { old?: unknown; sub?: unknown });
  const old = typeof b.old === "string" ? b.old : "";
  let s: Sub;
  try {
    s = cleanSub(b.sub);
  } catch {
    return quiet();
  }
  if (!old || !(await rows(c.db, "SELECT 1 FROM push_devices WHERE endpoint = ?", old)).length) return quiet();
  await write(c.db, [
    st(c.db, "DELETE FROM push_devices WHERE endpoint = ?1 AND endpoint <> ?2", s.endpoint, old),
    st(c.db, "UPDATE push_devices SET endpoint = ?1, id = ?2, p256dh = ?3, auth = ?4, seen_at = ?5, fails = 0 WHERE endpoint = ?6", s.endpoint, await deviceId(s.endpoint), s.p256dh, s.auth, c.now, old),
  ]);
  return json({ ok: true });
}
/** 關掉這一台（在這支手機上關、或登出時）。 */
export async function dropDevice(c: Ctx): Promise<{ ok: true }> {
  const { endpoint } = await c.body<{ endpoint?: unknown }>();
  if (typeof endpoint === "string") await run(c.db, "DELETE FROM push_devices WHERE endpoint = ? AND member_id = ?", endpoint, c.self.id);
  return { ok: true };
}
export async function myDevices(b: Base, member: string): Promise<PushDevice[]> {
  const list = await rows<{ id: string; ua: string; created_at: string; ok_at: string | null; fails: number }>(b.db, "SELECT id, ua, created_at, ok_at, fails FROM push_devices WHERE member_id = ? ORDER BY seen_at DESC LIMIT ?", member, MAX);
  return list.map((r) => ({ id: r.id, name: deviceName(r.ua), at: r.created_at, okAt: r.ok_at, bad: r.fails >= 3 }));
}
/** 這幾位之中，誰開了手機通知（聊天頭像旁的鈴鐺）。 */
export async function pushOn(b: Base, ids: readonly string[]): Promise<Set<string>> {
  return new Set(ids.length ? (await rows<{ m: string }>(b.db, "SELECT DISTINCT member_id AS m FROM push_devices WHERE member_id IN (SELECT value FROM json_each(?))", JSON.stringify(ids))).map((r) => r.m) : []);
}

/** 沒送到的原因，用看得懂的話說。 */
function reasonOf(r: "ok" | "gone" | "retry" | "error", status: number): string {
  if (r === "ok") return "";
  if (r === "gone") return "這支裝置已經關掉通知，已幫你移除。要收的話，請在那支裝置重新打開。";
  if (r === "retry") return "手機系統的推播服務現在很忙，過幾分鐘再試一次。";
  return `手機系統的推播服務沒有收下（代碼 ${status || "無"}），請在那支裝置關掉通知再打開一次。`;
}
/** 傳一則測試通知給自己的每一台，當場回報每一台真正的結果。不留站內通知。 */
export async function testPush(c: Ctx): Promise<PushTest> {
  const r = await pushTo(c, c.self.id, { title: "測試通知", body: "看到這則，就代表這支裝置收得到通知。", link: "/me/settings", id: `test-${Date.parse(c.now)}` }, { kind: "test" });
  return { devices: r.devices, ok: r.ok, results: r.each.map((x) => ({ id: x.id, name: x.name, ok: x.r === "ok", reason: reasonOf(x.r, x.status) })) };
}
/** 停用、離開的會員：裝置一起清掉（刪除帳號還可以回來的先留著；不是登記在案的會員就不該再收到）。名冊沒回答就下次再清。 */
export async function sweepDevices(b: Base): Promise<number> {
  const members = (await rows<{ m: string }>(b.db, "SELECT DISTINCT member_id AS m FROM push_devices")).map((r) => r.m);
  const away = await awayOf(b);
  let n = 0;
  for (let i = 0; i < members.length; i += 200) {
    const part = members.slice(i, i + 200);
    const cards = await b.roster.cards(part);
    const off = part.filter((m) => cards.get(m)?.state !== "ok" && !away.has(m));
    if (off.length) n += await run(b.db, "DELETE FROM push_devices WHERE member_id IN (SELECT value FROM json_each(?))", JSON.stringify(off));
  }
  return n + (await run(b.db, "DELETE FROM push_devices WHERE fails >= 10 AND COALESCE(ok_at, created_at) < ?", iso(Date.now() - 60 * 86_400_000)));
}

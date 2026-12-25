import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { type NoticePrefs, noticeDef } from "../../shared.ts";
import { bridgeNotices } from "./bridge.ts";
import { dropDevice, myDevices, renewDevice, saveDevice, testPush } from "./devices.ts";
import { homeworkNotices, homeworkTotal, readHomework } from "./homework.ts";
import { noticePage, pulse, readNotices, sentLog } from "./list.ts";
import { mailTypes } from "./mail-flush.ts";
import { mailGo, setPrefs, unsubPage } from "./prefs.ts";
import { pushKey } from "./push.ts";
import { myTodos } from "./todo.ts";

async function prefs(c: Ctx): Promise<NoticePrefs> {
  const me = c.self.id;
  const [r, p, devices] = await Promise.all([c.settings("notices"), row<{ important: number; monthly: number }>(c.db, "SELECT important, monthly FROM mail_prefs WHERE member_id = ?", me), myDevices(c, me)]);
  // 給會員看的只列會員自己收得到的種類，後台人員的不列。
  const types = mailTypes(r, "now").filter((t) => !noticeDef(t)!.staff).map((t) => noticeDef(t)!.label);
  return { mail: p?.important !== 0, monthly: p?.monthly !== 0, types, quietFrom: r.quietFrom, quietTo: r.quietTo, nightFrom: r.nightFrom, devices };
}
async function savePrefs(c: Ctx): Promise<NoticePrefs> {
  const b = await c.body<{ mail?: unknown; monthly?: unknown }>();
  await setPrefs(c, c.self.id, { ...(typeof b.mail === "boolean" ? { important: b.mail } : {}), ...(typeof b.monthly === "boolean" ? { monthly: b.monthly } : {}) }).run();
  return prefs(c);
}
const key = (c: Ctx) => ({ key: pushKey(c.env) });

export const routes: Routes = [
  get("/notices", "member", (c) => noticePage(c, c.q("group"), c.q("after"))),
  post("/notices/read", "member", async (c) => readNotices(c, (await c.body<{ ids?: unknown }>()).ids), { calm: true }),
  get("/notices/pulse", "member", pulse),
  get("/notices/settings", "member", prefs),
  put("/notices/settings", "member", savePrefs, { calm: true }),
  get("/notices/log", "member", sentLog),
  get("/notices/homework", "member", (c) => homeworkNotices(c, c.self.id)),
  post("/notices/homework/read", "member", async (c) => {
    const { id } = await c.body<{ id?: unknown }>();
    return readHomework(c, c.self.id, typeof id === "string" ? id : undefined);
  }, { calm: true }),
  /** 要我處理的事（聊天的「AI助理」、管理中心的「今天」）。 */
  get("/todos", "ready", myTodos),

  /** 公開金鑰：null＝伺服器還沒設定好，畫面就不提「打開通知」。 */
  get("/push/key", "open", key),
  get("/push/devices", "member", async (c) => ({ items: await myDevices(c, c.self.id), next: null })),
  post("/push/devices", "member", async (c) => (c.viewing ? fail(403, "viewing", "現在是用別人的身分看，不可以登記通知") : saveDevice(c, await c.body())), { calm: true }),
  del("/push/devices/:id", "member", async (c) => {
    await run(c.db, "DELETE FROM push_devices WHERE id = ? AND member_id = ?", c.params.id!, c.self.id);
    return { items: await myDevices(c, c.self.id), next: null };
  }, { calm: true }),
  post("/push/off", "member", dropDevice, { calm: true }),
  post("/push/renew", "open", renewDevice),
  post("/push/test", "member", testPush),

  /** 全站一共交了幾份作業：公開的數字。 */
  get("/homework/total", "open", homeworkTotal),
];
/** 舊網址：已經寄出去的信、會員手機裡的背景程式、繳作業系統還在用，不可以拿掉。 */
export const compat: Routes = [
  get("/push/key", "open", (c) => ({ publicKey: pushKey(c.env) })),
  post("/push/renew", "open", renewDevice),
  get("/mail/unsub", "open", (c) => unsubPage(c, c.q("t") ?? "", null)),
  post("/mail/unsub", "open", (c) => unsubPage(c, c.q("t") ?? "", c.q("on") === "1" ? "on" : "off")),
  get("/mail/go", "open", (c) => mailGo(c, c.q("t") ?? "", c.q("m") ?? "", c.q("to") ?? "/")),
  post("/internal/notices", "open", bridgeNotices),
];

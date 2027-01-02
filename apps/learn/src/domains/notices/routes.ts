import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { NOTICE_TYPES, type NoticeHelper, type NoticePrefs, type NoticeTypeDef } from "../../shared.ts";
import { bridgeNotices } from "./bridge.ts";
import { dropDevice, myDevices, renewDevice, saveDevice, testPush } from "./devices.ts";
import { homeworkNotices, homeworkTotal, readHomework } from "./homework.ts";
import { noticePage, pulse, readNotices, sentLog } from "./list.ts";
import { mailTypes } from "./mail-flush.ts";
import { mailGo, setPrefs, unsubPage } from "./prefs.ts";
import { pushKey } from "./push.ts";
import { pushMode } from "./ring.ts";
import { myTodos } from "./todo.ts";

async function prefs(c: Ctx): Promise<NoticePrefs> {
  const me = c.self.id;
  const [r, p, devices] = await Promise.all([c.settings("notices"), row<{ important: number; weekly: number }>(c.db, "SELECT important, weekly FROM mail_prefs WHERE member_id = ?", me), myDevices(c, me)]);
  // 只列他自己收得到的：有職務的人才會收到待辦、課表提醒這類給管理的人的通知；給擁有者的主動提醒不列。
  const staff = !!c.me!.roles?.length || !!c.me!.founder;
  const all = Object.entries(NOTICE_TYPES as Record<string, NoticeTypeDef>).filter(([k, d]) => !d.old && k !== "watch" && k !== "nas_down" && (staff || !d.staff));
  const names = (is: (type: string) => boolean) => [...new Set(all.filter(([k]) => is(k)).map(([, d]) => d.label))];
  const mails = new Set([...mailTypes(r, "now"), ...mailTypes(r, "daily")]);
  const kinds = { ring: names((t) => pushMode(r, t) === "ring"), quiet: names((t) => pushMode(r, t) === "quiet"), none: names((t) => pushMode(r, t) === "none"), mail: names((t) => mails.has(t)) };
  return { mail: p?.important !== 0, weekly: p?.weekly !== 0, kinds, quietFrom: r.quietFrom, quietTo: r.quietTo, nightFrom: r.nightFrom, devices };
}
async function savePrefs(c: Ctx): Promise<NoticePrefs> {
  const b = await c.body<{ mail?: unknown; weekly?: unknown }>();
  await setPrefs(c, c.self.id, { ...(typeof b.mail === "boolean" ? { important: b.mail } : {}), ...(typeof b.weekly === "boolean" ? { weekly: b.weekly } : {}) }).run();
  return prefs(c);
}
/** 舊的分法 → 哪一位 AI助理。 */
const OLD_GROUP: Record<string, NoticeHelper> = { comment: "comment", others: "task" };
const key = (c: Ctx) => ({ key: pushKey(c.env) });

export const routes: Routes = [
  // group、沒有 helper：2026-12-27 以前的 App（還有鈴鐺那一頁）還開著時會這樣問，照樣回，不會看到一片空白。
  get("/notices", "member", (c) => noticePage(c, c.q("helper") ?? OLD_GROUP[c.q("group") ?? ""] ?? null, c.q("after"))),
  post("/notices/read", "member", async (c) => readNotices(c, await c.body()), { calm: true }),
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
  get("/mail/go", "open", (c) => mailGo(c, c.q("t") ?? "", c.q("w") ?? "", c.q("to") ?? "/")),
  post("/internal/notices", "open", bridgeNotices),
];

/** 後台「溝通 › 聊天」：誰可以代表寰宇總部回訊息、哪些中心一開始就顯示「會後會」。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { audit } from "../../kernel/audit.ts";
import { unitById } from "../../kernel/org.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import { type Routes, get, put } from "../../kernel/router.ts";
import { fail } from "../../kernel/http.ts";
import type { ChatAdmin, ChatPeer } from "../../shared.ts";
import { picked, secretaries, setSecretaries } from "./hq.ts";
import { mustMember, peersOf } from "./people.ts";

async function page(c: Ctx): Promise<ChatAdmin> {
  const [chosen, now, amg] = await Promise.all([picked(c), secretaries(c, true), loadSetting(c, "chat")]);
  const peers = await peersOf(c, now);
  return { secretaries: now.map((x) => peers.get(x)!).filter((x): x is ChatPeer => !!x), auto: !chosen.length, amg: { units: amg.value.amgUnits, ver: amg.ver } };
}
/** 換一組秘書：按了就生效。會員看到的永遠是「寰宇總部」，換人以後原本的對話都還在。 */
async function saveSecretaries(c: Ctx): Promise<ChatAdmin> {
  const { ids } = await c.body<{ ids?: unknown }>();
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && !!x))];
  const before = await picked(c);
  for (const id of list) if (!before.includes(id)) await mustMember(c, id);
  await setSecretaries(c, list);
  await audit(c, "chat.secretaries", "chat", "", `總部秘書改成 ${list.length} 位`).run();
  return page(c);
}
async function saveAmg(c: Ctx): Promise<ChatAdmin> {
  const { units, ver } = await c.body<{ units?: unknown; ver?: number }>();
  const list = (Array.isArray(units) ? units : []).filter((x): x is string => typeof x === "string");
  for (const id of list) if (!(await unitById(c, id))) return fail(400, "bad_unit", "找不到這個中心，請從清單裡選");
  await saveSetting(c, "chat", { amgUnits: list }, ver, "已改會後會中心");
  return page(c);
}
export const adminRoutes: Routes = [get("/admin/chat", "page:chat", page), put("/admin/chat/secretaries", "page:chat", saveSecretaries), put("/admin/chat/amg", "page:chat", saveAmg)];

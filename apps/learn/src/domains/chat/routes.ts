import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { type Routes, get, post } from "../../kernel/router.ts";
import { fromHere } from "../../kernel/session.ts";
import * as bc from "./broadcast.ts";
import { access } from "./broadcast-may.ts";
import { lineTalk } from "./line-log.ts";
import { linkCard } from "./links.ts";
import { hiddenList, setHidden } from "./hide.ts";
import { home, setPin } from "./list.ts";
import { meet } from "./meet.ts";
import { addFriend, lookFriend, myCode, setTag } from "./people.ts";
import { search } from "./search.ts";
import { share } from "./share.ts";
import * as talk from "./talk.ts";

/**
 * 即時連線：App 開著時一條連線接全部聊天的新事情。連不上、斷掉時，前台會自己改成定時問。
 * 瀏覽器的即時連線不受「只准自己的網站」限制，所以這裡要自己檢查是不是從我們的網站來的。
 */
async function live(c: Ctx): Promise<Response> {
  if (c.viewing) return fail(403, "viewing", "現在是用別人的身分看，不能看聊天");
  fromHere(c);
  const ns = c.env.CHAT_INBOX;
  if (!ns || c.req.headers.get("upgrade") !== "websocket") return fail(426, "not_live", "這裡只接即時連線");
  const me = c.self;
  return ns.get(ns.idFromName(me.id)).fetch(new Request("https://chat/live", { headers: { upgrade: "websocket", "x-sid": me.sid } }));
}

/** 固定的字要寫在 :id 前面看得到的地方：/chat/find 是搜尋，不是第 find 號對話。 */
export const routes: Routes = [
  get("/chat", "member", home),
  get("/chat/hidden", "member", hiddenList),
  post("/chat/hide", "ready", setHidden),
  get("/chat/live", "member", live),
  get("/chat/search", "member", search),
  get("/chat/link", "member", linkCard),
  get("/chat/line", "member", lineTalk),
  get("/chat/code", "member", myCode),
  get("/chat/friends", "member", lookFriend),
  post("/chat/friends", "ready", addFriend),
  post("/chat/meet", "ready", meet),
  post("/chat/tag", "ready", setTag),
  post("/chat/open", "ready", talk.open),
  post("/chat/share", "ready", share),

  get("/chat/broadcast", "member", bc.history),
  get("/chat/broadcast/access", "member", access),
  get("/chat/broadcast/options", "member", bc.choices),
  post("/chat/broadcast/count", "ready", bc.count),
  post("/chat/broadcast/test", "ready", bc.tryOut),
  post("/chat/broadcast", "ready", bc.create),
  post("/chat/broadcast/:id/edit", "ready", bc.edit),
  post("/chat/broadcast/:id/erase", "ready", bc.erase),
  post("/chat/broadcast/:id/go", "ready", bc.go),
  post("/chat/broadcast/:id/hide", "ready", bc.hide),
  get("/chat/broadcast/:id/readers", "member", bc.readers),

  get("/chat/:id", "member", talk.page),
  get("/chat/:id/find", "member", talk.find),
  get("/chat/:id/date", "member", talk.jump),
  post("/chat/:id/read", "member", talk.read, { calm: true }),
  post("/chat/:id/send", "ready", talk.send),
  post("/chat/:id/recall", "ready", talk.recall),
  post("/chat/:id/pin", "ready", setPin),
];

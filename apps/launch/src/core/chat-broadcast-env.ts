import type { Env } from "../d1.ts";
import { lookupRankCenter } from "../central-lookups.ts";
import { sendPush } from "../push.ts";
import type { BcDeps } from "./chat-broadcast.ts";
import { chatDb } from "./chat.ts";

/** 正式環境的群發依賴：會員名冊＝主資料庫 member_profiles、獎銜中心問中央、推播用 push_subscriptions（杜杜龍 2026-12-18）。 */
export function bcDeps(env: Env): BcDeps {
  const main = env.DB;
  return {
    chat: chatDb(env), // 一定要用 chatDb：群發的訊息存進各聊天室的小房間（杜杜龍 2026-12-19）
    members: async (after, limit) => (await main.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub > ? AND sub NOT LIKE '@%' AND sub NOT LIKE 'demo-%' ORDER BY sub LIMIT ?").bind(after, limit).all<{ sub: string; name: string; avatar: string }>()).results,
    classify: (subs) => lookupRankCenter(env.CENTRAL_SERVICE_SECRET, subs),
    skip: async () => (await import("./founder.ts")).founderSubs(main),
    push: async (sub, msg) => {
      const { results } = await main.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_sub = ?").bind(sub).all<{ endpoint: string; p256dh: string; auth: string }>();
      for (const d of results) if ((await sendPush(env, d, msg)) === "gone") await main.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint).run();
    },
  };
}

import type { Env } from "../d1.ts";
import { lookupRankCenter } from "../central-lookups.ts";
import { staffSearch } from "../central-staff.ts";
import { sendPush } from "../push.ts";
import type { BcDeps } from "./chat-broadcast.ts";
import { chatDb } from "./chat.ts";

/**
 * 正式環境的群發依賴：會員名冊＝主資料庫 member_profiles、獎銜中心身份問中央、推播用 push_subscriptions（杜杜龍 2026-12-18）。
 * token＝發送者本人的登入（讀職務名單用；只有超級管理員讀得到，其他人讀不到就沒有職務篩選）。
 * 推播分頁丟進專用佇列 learn-push（同時處理 10 頁；杜杜龍 2026-12-22 群發新架構），沒有就用 learn-jobs，再沒有就當場發。
 */
export function bcDeps(env: Env, token = ""): BcDeps {
  const main = env.DB;
  const q = env.PUSH_JOBS ?? env.JOBS;
  return {
    chat: chatDb(env), // 一定要用 chatDb：群發的訊息存進各聊天室的小房間（杜杜龍 2026-12-19）
    members: async (after, limit) => (await main.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub > ? AND sub NOT LIKE '@%' AND sub NOT LIKE 'demo-%' ORDER BY sub LIMIT ?").bind(after, limit).all<{ sub: string; name: string; avatar: string }>()).results,
    classify: (subs) => lookupRankCenter(env.CENTRAL_SERVICE_SECRET, subs),
    duties: async () => {
      if (!token) return null;
      const r = await staffSearch(token);
      return r.available ? new Map(r.members.map((m) => [m.memberId, m.roles])) : null;
    },
    skip: async () => (await import("./founder.ts")).founderSubs(main),
    pushable: async (after, limit) => (await main.prepare("SELECT DISTINCT member_sub AS s FROM push_subscriptions WHERE member_sub > ? AND failures < 3 ORDER BY member_sub LIMIT ?").bind(after, limit).all<{ s: string }>()).results.map((x) => x.s),
    push: async (sub, msg) => {
      const { results } = await main.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_sub = ?").bind(sub).all<{ endpoint: string; p256dh: string; auth: string }>();
      let n = 0;
      for (const d of results) {
        const r = await sendPush(env, d, { ...msg, now: true });
        if (r === "ok") n++;
        else if (r === "gone") await main.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint).run();
      }
      return n;
    },
    ...(q ? { enqueue: (job, delaySec) => q.send(job, delaySec ? { delaySeconds: Math.min(43_200, Math.max(1, delaySec)) } : undefined) } : {}),
  };
}

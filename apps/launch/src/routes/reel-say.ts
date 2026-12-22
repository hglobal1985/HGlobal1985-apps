/** 「說一句話就能改」的網址（試用，功能開關 reels_rec_say；移除方法見 contract/reel-say.ts 開頭）。只回提議，不會改到設定。 */
import type { Handler } from "../api-core.ts";
import { cleanRec, REC_WHO } from "../contract.ts";
import { fail, readJson, requireMember } from "../core/base.ts";
import { featureOn } from "../core/feature-flags.ts";
import { understandSay } from "../core/reel-say.ts";
import { loadWorld } from "../core/reel-studio.ts";

export const reelSayRoutes: [string, RegExp, Handler][] = [
  [
    "POST",
    /^\/admin\/reels-say$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (!s.roles.includes("super_admin") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員可以使用");
      if (!(await featureOn(ctx, "reels_rec_say"))) fail(404, "not_found", "這個功能已經關閉");
      const b = await readJson<{ text?: unknown; who?: unknown; doc?: unknown; said?: unknown }>(ctx.req);
      const text = typeof b.text === "string" ? b.text.trim().slice(0, 200) : "";
      if (!text) fail(400, "bad_request", "請說一句話");
      const w = await loadWorld(ctx);
      const said = (Array.isArray(b.said) ? b.said : []).filter((x): x is string => typeof x === "string").slice(-4).map((x) => x.slice(0, 200));
      return understandSay(ctx.env, ctx.db, { text, who: REC_WHO.find((x) => x.key === b.who)?.key ?? "non", doc: cleanRec(b.doc), tags: w.tags, videos: w.videos, said }).catch((e) => fail(503, "ai_stopped", e instanceof Error ? e.message : "AI 暫時沒有回應，請再試一次"));
    },
  ],
];

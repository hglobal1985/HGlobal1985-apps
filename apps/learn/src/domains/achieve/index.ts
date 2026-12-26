/** 學習成就、徽章、排行榜、中心一起種的樹（負責：6 走）。 */
import { st } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import { rows } from "../../kernel/db.ts";
import { del, get, post, put } from "../../kernel/router.ts";
import { addBadge, adminBadges, badgeTargets, drawBadges, myBadges, removeBadge, setBadge, undos } from "./badges.ts";
import { badgeRows } from "./data.ts";
import { closeMonth, rankPage } from "./rank.ts";
import { tables } from "./tables.ts";
import { check, did, fill, sweep } from "./uses.ts";

export const achieve: Domain = {
  name: "achieve",
  tables,
  routes: [
    get("/badges", "member", myBadges),
    post("/did", "member", did, { calm: true }),
    get("/rank", "member", rankPage),
    get("/admin/badges", "page:badges", adminBadges),
    post("/admin/badges", "page:badges", addBadge),
    get("/admin/badge-targets", "page:badges", badgeTargets),
    post("/admin/badges/draw", "page:badges", drawBadges),
    put("/admin/badges/:id", "page:badges", setBadge),
    del("/admin/badges/:id", "page:badges", removeBadge),
  ],
  undos,
  notes: { badges: { ask: (c) => st(c.db, "SELECT COUNT(*) AS n FROM member_badges m JOIN badges b ON b.id = m.badge_id WHERE m.member_id = ?", c.me.id), say: ({ n }) => (n ? `${n} 枚` : "") } },
  jobs: {
    "achieve.check": { label: "看有沒有新的徽章", lane: "fast", maxTries: 3, run: check },
    "achieve.fill": { label: "搬家以前就做到的徽章，靜靜補上", lane: "fast", maxTries: 3, run: fill },
  },
  crons: [
    { name: "achieve.sweep", label: "補發今天漏掉的徽章", every: "daily@21:10", run: sweep },
    { name: "achieve.month", label: "結算上個月各中心的樹", every: "daily@00:40", run: closeMonth },
  ],
  /** 每週學習報告：這段期間拿到的徽章。 */
  report: {
    badges: async (b, { members, from, to }) => {
      const [got, book] = await Promise.all([
        rows<{ m: string; id: string }>(b.db, "SELECT member_id AS m, badge_id AS id FROM member_badges WHERE member_id IN (SELECT value FROM json_each(?)) AND at >= ? AND at < ? ORDER BY at", JSON.stringify(members), from, to),
        badgeRows(b),
      ]);
      const title = new Map(book.map((x) => [x.id, x.title]));
      const out = new Map<string, string[]>();
      for (const r of got) if (title.has(r.id)) out.set(r.m, [...(out.get(r.m) ?? []), title.get(r.id)!]);
      return out;
    },
  },
};

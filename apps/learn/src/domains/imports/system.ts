/** 排程做的事沒有人在操作：用「系統」的身分走和人一樣的那條發布的路（舊版本裡寫「自動加入」）。 */
import type { Viewer } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { Ctx } from "../../kernel/ctx.ts";

export const SYSTEM = "system";
const WHO: Viewer = {
  id: SYSTEM, code: null, name: "自動加入", avatar: null, kind: "partner", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [{ role: "super_admin", unit: null }],
  founder: false, spouse: null, since: null, registered: false, state: "ok", ver: 0, sid: "", unsure: false, needsSetup: false, waiting: [], badgeSet: null,
};
export function asSystem(b: Base): Ctx {
  const c = new Ctx(new Request("https://system.invalid/"), b.env, b.exec, { roster: b.roster, id: b.id });
  c.viewer = c.real = WHO;
  c.fresh = true;
  return c;
}

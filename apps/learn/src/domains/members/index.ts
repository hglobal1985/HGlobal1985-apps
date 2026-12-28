/** 本人的資料、夫妻、上手、審核、職務，和會員中心送來的變動（負責：1 會員中心）。 */
import type { Domain } from "../../kernel/domain.ts";
import { amCardRoutes, undoAmCard } from "./am-card.ts";
import { deviceRoutes } from "./devices.ts";
import { follow } from "./follow.ts";
import { inviteCard, inviteRoutes } from "./invite.ts";
import { suggestNames } from "./names.ts";
import { pairRoutes } from "./pairs.ts";
import { passRoutes } from "./pass.ts";
import { pickRoutes } from "./picks.ts";
import { routes, undoBatch } from "./routes.ts";
import { tables } from "./tables.ts";
import { memberTodos } from "./todos.ts";
import { memberWatches } from "./watches.ts";

const again = async (j: Parameters<typeof follow>[0]) => {
  const { done, told } = await follow(j);
  return done || told ? { note: [done && `跟著搬了 ${done} 件`, told && `放了 ${told} 則通知`].filter(Boolean).join("、") } : undefined;
};
export const members: Domain = {
  name: "members",
  tables,
  routes: [...routes, ...amCardRoutes, ...deviceRoutes, ...inviteRoutes, ...pairRoutes, ...passRoutes, ...pickRoutes],
  card: inviteCard,
  undos: { "id.batch": undoBatch, "members.am-card": undoAmCard },
  todos: memberTodos,
  watches: memberWatches,
  crons: [
    { name: "members.follow", label: "跟上會員中心的變動", every: "1m", run: again },
    { name: "members.names", label: "看上手的名字是哪一位（AI 寫建議）", every: "1h", guard: true, run: suggestNames },
  ],
  jobs: { "members.follow": { label: "拿會員中心的通知", lane: "fast", maxTries: 3, run: again } },
};

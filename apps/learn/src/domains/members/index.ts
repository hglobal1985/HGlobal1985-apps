/** 本人的資料、夫妻、上手、審核、職務，和會員中心送來的變動（負責：1 會員中心）。 */
import type { Domain } from "../../kernel/domain.ts";
import { follow } from "./follow.ts";
import { routes } from "./routes.ts";
import { tables } from "./tables.ts";

const again = async (j: Parameters<typeof follow>[0]) => {
  const { done, told } = await follow(j);
  return done || told ? { note: [done && `跟著搬了 ${done} 件`, told && `放了 ${told} 則通知`].filter(Boolean).join("、") } : undefined;
};
export const members: Domain = {
  name: "members",
  tables,
  routes,
  crons: [{ name: "members.follow", label: "跟上會員中心的變動", every: "1m", run: again }],
  jobs: { "members.follow": { label: "拿會員中心的通知", lane: "fast", maxTries: 3, run: again } },
};

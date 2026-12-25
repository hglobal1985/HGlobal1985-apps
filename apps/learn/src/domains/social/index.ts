/** 讚、留言、分享次數、訂閱（負責：2 看）。 */
import type { Domain } from "../../kernel/domain.ts";
import { followRoutes } from "./follow.ts";
import { likeRoutes } from "./like.ts";
import { tables } from "./tables.ts";

export const social: Domain = { name: "social", routes: [...followRoutes, ...likeRoutes], tables };

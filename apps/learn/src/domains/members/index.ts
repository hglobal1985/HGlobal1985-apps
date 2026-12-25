/** 本人的資料、夫妻、上手、審核、職務，和會員中心送來的變動（負責：1 會員中心）。 */
import type { Domain } from "../../kernel/domain.ts";
import { routes } from "./routes.ts";
import { tables } from "./tables.ts";

export const members: Domain = { name: "members", tables, routes };

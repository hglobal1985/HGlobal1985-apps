/** 中心頁、課表、公告（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { centerAlbumUndos } from "./albums.ts";
import { centerUndos } from "./edit.ts";
import { centerFileUndos } from "./files.ts";
import { cardOfCenter } from "./page.ts";
import { routes } from "./routes.ts";
import { scheduleCrons, scheduleJobs } from "./schedules.ts";
import { tables } from "./tables.ts";

export const centers: Domain = { name: "centers", routes, tables, jobs: scheduleJobs, crons: scheduleCrons, undos: { ...centerUndos, ...centerFileUndos, ...centerAlbumUndos }, card: cardOfCenter };

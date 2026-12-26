/** 開機（手機 App 版）。說明看 start.web.ts。 */
import { wireApi } from "@kit/data/client.ts";
import { installBack, wirePages } from "@kit/layers";
import { startSession } from "@kit/session";
import { startSkin } from "@kit/skin";
import { firstData } from "@shared/first/index.ts";
import { movedPath, TABS } from "@shared/routes.ts";
import { SITES } from "@shared/sites.ts";
import { installCrashReport } from "./crash-report";
import { loadPage } from "./routes";

export function start(): void {
  installCrashReport();
  installBack((path) => TABS.some((t) => t.path === path));
  wirePages({ load: loadPage, first: firstData, moved: movedPath });
  wireApi({ base: SITES.learn });
  startSession(null);
  startSkin();
}

/** 手機 App 版：交給手機打開。 */
import { openOutside } from "@kit/layers";
import { apiUrl } from "@kit/data";
import type { FileUrl } from "./view.ts";

export const saveUrl = async (f: FileUrl): Promise<void> => openOutside(apiUrl(f.url));
/** 開新視窗看：網址要先問伺服器。 */
export const openTab = async (ask: () => Promise<string>): Promise<void> => openOutside(apiUrl(await ask()));

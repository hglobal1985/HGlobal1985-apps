import { cleanCenterTabs } from "../walk/center.ts";
import { setting } from "./def.ts";

/** 「walk」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const walkSettings = {
  /** 中心頁有哪幾個分頁、叫什麼、照什麼順序：全部中心共用。 */
  center_tabs: setting(cleanCenterTabs(null), cleanCenterTabs),
};

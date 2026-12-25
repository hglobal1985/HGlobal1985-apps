import { cleanCenterTabs } from "../walk/center.ts";
import { setting, shape } from "./def.ts";

/** 中心封面和相簿：照片停幾秒換下一張；短片最長幾秒、壓縮後最大多少 MB。 */
const ALBUM = { photoSec: 2, videoSec: 60, videoMb: 25 };
export type AlbumSetting = typeof ALBUM;

/** 「walk」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const walkSettings = {
  /** 中心頁有哪幾個分頁、叫什麼、照什麼順序：全部中心共用。 */
  center_tabs: setting(cleanCenterTabs(null), cleanCenterTabs),
  album: setting(ALBUM, shape(ALBUM, { photoSec: [1, 10], videoSec: [5, 60], videoMb: [2, 60] })),
};

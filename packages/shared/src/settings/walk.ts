import { type AlbumGroupSet, cleanAlbumGroups } from "../walk/album.ts";
import { cleanCenterTabs, cleanReel, type ReelShow } from "../walk/center.ts";
import { cleanHeads, cleanTileOrder } from "../walk/find.ts";
import { cleanMeTiles } from "../walk/me.ts";
import { RANK_SETTING } from "../walk/rank.ts";
import { cleanSearch } from "../walk/search.ts";
import { cleanTasks } from "../walk/task.ts";
import { setting, shape } from "./def.ts";

/** 中心封面和相簿：照片停幾秒換下一張；短片最長幾秒、壓縮後最大多少 MB；每個中心最多指定幾張必播；相簿有哪幾類、叫什麼、照什麼順序。 */
const ALBUM = { photoSec: 2, videoSec: 60, videoMb: 25, mustMax: 12 };
const albumNumbers = shape(ALBUM, { photoSec: [1, 15], videoSec: [5, 60], videoMb: [2, 60], mustMax: [1, 60] });
/** 中心最上面的封面：幾秒換一張就是 photoSec，其他的在 reel。每個中心可以改自己的。 */
const REEL: Omit<ReelShow, "sec"> = { from: "both", course: true, text: true, whole: false, fill: true, move: "random" };
export type AlbumSetting = typeof ALBUM & { groups: AlbumGroupSet[]; reel: Omit<ReelShow, "sec"> };
const cleanAlbum = (v: unknown): AlbumSetting => {
  const { sec: _, ...reel } = cleanReel((v as Partial<AlbumSetting> | null)?.reel);
  return { ...albumNumbers(v), groups: cleanAlbumGroups((v as Partial<AlbumSetting> | null)?.groups), reel: { ...REEL, ...reel } };
};

/** 「walk」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const walkSettings = {
  /** 中心頁有哪幾個分頁、叫什麼、照什麼順序：全部中心共用。 */
  center_tabs: setting(cleanCenterTabs(null), cleanCenterTabs),
  album: setting(cleanAlbum(null), cleanAlbum),
  /** 找課每一區的名稱和順序、相簿要不要放進去。每一區自己的整頁也要寫一樣的名稱，所以跟著第一批資料給前台。 */
  heads: setting(cleanHeads(null), cleanHeads, true),
  /** 課程活動、安麗產品這兩列的大卡照什麼順序。 */
  tiles: setting(cleanTileOrder(null), cleanTileOrder),
  /** 搜尋的每一個門檻。 */
  search: setting(cleanSearch(null), cleanSearch),
  /** 排行榜：要不要開、列前幾名、平均榜最少幾人。 */
  rank: setting(RANK_SETTING, shape(RANK_SETTING, { top: [3, 100], minPeople: [1, 100] })),
  /** 「我的」每一種身分的格子照什麼順序。 */
  me_tiles: setting(cleanMeTiles(null), cleanMeTiles),
  /** 三件小事、每天的學習目標。 */
  tasks: setting(cleanTasks(null), cleanTasks),
};

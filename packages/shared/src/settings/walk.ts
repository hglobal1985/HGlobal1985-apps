import { type AlbumGroupSet, cleanAlbumGroups } from "../walk/album.ts";
import { cleanCenterTabs } from "../walk/center.ts";
import { cleanHeads, cleanTileOrder } from "../walk/find.ts";
import { cleanMeTiles } from "../walk/me.ts";
import { RANK_SETTING } from "../walk/rank.ts";
import { cleanSearch } from "../walk/search.ts";
import { cleanTasks } from "../walk/task.ts";
import { setting, shape } from "./def.ts";

/** 中心封面和相簿：照片停幾秒換下一張；短片最長幾秒、壓縮後最大多少 MB；相簿有哪幾類、叫什麼、照什麼順序。 */
const ALBUM = { photoSec: 2, videoSec: 60, videoMb: 25 };
const albumNumbers = shape(ALBUM, { photoSec: [1, 10], videoSec: [5, 60], videoMb: [2, 60] });
export type AlbumSetting = typeof ALBUM & { groups: AlbumGroupSet[] };
const cleanAlbum = (v: unknown): AlbumSetting => ({ ...albumNumbers(v), groups: cleanAlbumGroups((v as Partial<AlbumSetting> | null)?.groups) });

/** 每人可以建立幾份清單：基本的份數，拿到指定的徽章再多幾份。 */
export type ListLimits = { base: number; more: { badge: string; add: number }[] };
const cleanLimits = (v: unknown): ListLimits => {
  const s = (v && typeof v === "object" ? v : {}) as Partial<ListLimits>;
  const int = (x: unknown, lo: number, hi: number, def: number) => (Number.isFinite(Number(x)) && x !== null ? Math.min(hi, Math.max(lo, Math.round(Number(x)))) : def);
  const more = (Array.isArray(s.more) ? s.more : []).filter((x) => x && typeof x.badge === "string" && x.badge).map((x) => ({ badge: x.badge, add: int(x.add, 1, 50, 1) }));
  return { base: int(s.base, 0, 50, 2), more: more.filter((x, i) => more.findIndex((y) => y.badge === x.badge) === i) };
};

/** 「walk」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const walkSettings = {
  /** 中心頁有哪幾個分頁、叫什麼、照什麼順序：全部中心共用。 */
  center_tabs: setting(cleanCenterTabs(null), cleanCenterTabs),
  album: setting(cleanAlbum(null), cleanAlbum),
  lists: setting<ListLimits>(cleanLimits(null), cleanLimits),
  /** 找課每一區的名稱和順序、相簿要不要放進去。每一區自己的整頁也要寫一樣的名稱，所以跟著第一批資料給前台。 */
  heads: setting(cleanHeads(null), cleanHeads, true),
  /** 課程活動、安麗產品這兩列的大卡照什麼順序。 */
  tiles: setting(cleanTileOrder(null), cleanTileOrder),
  /** 搜尋的每一個門檻、一鍵標籤。 */
  search: setting(cleanSearch(null), cleanSearch),
  /** 排行榜：要不要開、列前幾名、平均榜最少幾人。 */
  rank: setting(RANK_SETTING, shape(RANK_SETTING, { top: [3, 100], minPeople: [1, 100] })),
  /** 「我的」每一種身分的格子照什麼順序。 */
  me_tiles: setting(cleanMeTiles(null), cleanMeTiles),
  /** 三件小事、每天的學習目標。 */
  tasks: setting(cleanTasks(null), cleanTasks),
};

/** 一區（domains/<名字>/index.ts）要交出來的東西。全部可以不寫，只有 name 和 tables 一定要。 */
import type { AtHook, CardHook } from "./at.ts";
import type { Base } from "./base.ts";
import type { Crons } from "./cron.ts";
import type { Jobs } from "./jobs.ts";
import type { Routes } from "./router.ts";
import type { ReportParts, Seek, TodoSource, Watch } from "./sources.ts";
import type { MeTileKey } from "../shared.ts";
import type { Ctx } from "./ctx.ts";
import type { Stmt } from "./db.ts";
import type { Tables } from "./tables.ts";
import type { Undos } from "./undo.ts";
import type { TileSource } from "./tiles.ts";

export type Domain = {
  name: string;
  /** 新的網址：/api/v3 底下，寫 "/centers/:id" 這樣。 */
  routes?: Routes;
  /** 還要繼續能用的舊網址：/api/v2 底下（圖片、檔案、LINE、別的 App 在用的）。 */
  compat?: Routes;
  /** 不在 /api 底下、也不是 App 畫面的網址（例：雲端瀏覽器畫檔案封面用的那一頁）：自己回整個 Response，need 一律 "open"。 */
  site?: Routes;
  /** 這個網址是不是我這一區的（/icook/001、/TW…/LINE、/TW…/清單名稱）；不是就回 null（kernel/at.ts）。 */
  at?: AtHook;
  /** 我這一區的網址分享出去的預覽卡；不是我的、不給看的回 null（用網站的預覽卡）。 */
  card?: CardHook;
  jobs?: Jobs;
  crons?: Crons;
  /** 這一區負責寫的資料表，一張都不能漏（kernel/tables.ts）。 */
  tables: Tables;
  undos?: Undos;
  /** 要人處理的事：聊天的「AI助理」、管理中心的「今天」、早上的提醒都用這一份（kernel/sources.ts）。 */
  todos?: TodoSource[];
  /** 主動提醒：重複待決定、額度快用完、同步失敗…有新的狀況就通知超級管理員一次（kernel/sources.ts）。 */
  watches?: Watch[];
  /** 清單、搜尋結果裡的一列：這一區的東西長什麼樣子（kernel/tiles.ts）。看不到、刪掉的不要放進結果。 */
  tiles?: TileSource;
  /** 「我的」那幾格右邊的小字（「4 份」）：問一句（主資料庫，只回一列）、怎麼寫；全部的區一趟問完。寫成空字串就不出現。 */
  notes?: Partial<Record<MeTileKey, { ask: (c: Ctx) => Stmt; say: (row: { n: number }) => string }>>;
  /** 每週學習報告裡由這一區算的段落（推薦、熱門、徽章、金句）。 */
  report?: ReportParts;
  /** 搜尋的加強版：影片裡講過的話。 */
  seek?: Seek;
  /**
   * 帳號合併、拆回、刪除時，除了照 tables 搬資料以外還要做的（例如重新數一次有幾個讚）。由 domains/members/follow.ts 叫：
   * merged、split 在資料搬好以後，gone 在刪掉以前。中途壞掉會整段再來一次，所以重做也不可以壞。
   */
  merged?: (b: Base, from: string, to: string) => Promise<void>;
  /** 合併錯了拆開：from＝拆回來的舊帳號、to＝原本併到誰。 */
  split?: (b: Base, from: string, to: string) => Promise<void>;
  /** 刪除帳號：列先不見了，就不知道他有哪些檔案、聊天室要收，所以在刪他的列「以前」叫。 */
  gone?: (b: Base, id: string) => Promise<void>;
  /** 刪除帳號、還在可以回來的期限內：資料留著，但別人不可以再看到（members/away.ts）。重做也不可以壞。 */
  left?: (b: Base, id: string) => Promise<void>;
  /** 他回來了：期限內回來的照原樣恢復；已經永久清除的，只有以前的對話接得回來。 */
  back?: (b: Base, id: string) => Promise<void>;
};

let all: readonly Domain[] = [];
/** App 啟動時登記全部的區：背景要「每一區都做一次」時用（合併帳號、刪除帳號）。 */
export const knowDomains = (list: readonly Domain[]): void => void (all = list);
export const allDomains = (): readonly Domain[] => all;

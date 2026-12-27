/** 管理中心：今天、設定的修改紀錄、操作紀錄（前後端共用的格式）。三種身分在 audience.ts、花費與備份在 ops.ts。 */
import type { Pic } from "./content.ts";
import type { WhyRow } from "./gate-why.ts";
import type { MemberKind } from "./member.ts";
import type { TodoGroup, WatchItem } from "./talk.ts";

/** 後台找人：挑一位、搜尋、紀錄上的名字都用這一種。 */
export type PersonRow = { id: string; code: string | null; name: string; /** 還沒填本名：名字是登入帳號上的。 */ noName?: true; avatar: string | null; kind: MemberKind; /** 獎銜代碼、名稱。 */ rank: string; rankName: string; center: string; since: string | null; /** 還沒註冊、只在人名簿裡的是 false。 */ registered: boolean };

/** 常用的後台頁（代碼），最常用的在前面；跟著帳號走，換手機也一樣。 */
export type OftenPages = { codes: string[] };

/** 為什麼看不到：找會員、找課（影片）、結果。 */
export type WhyPeople = { items: PersonRow[]; /** 有找到、但不是你負責的中心時的說明。 */ note: string };
export type WhyItem = { course: string; lesson: string | null; title: string; sub: string; path: string; pic: Pic | null };
export type WhyPage = {
  /** null＝沒有登入的訪客。 */
  who: PersonRow | null;
  /** 他還有東西在等審核時的一句話。 */
  note: string;
  item: WhyItem;
  /** 會不會出現在他的清單、搜尋。 */
  see: boolean;
  open: boolean;
  /** 他打開時畫面上寫的那一句。 */
  text: string;
  rows: WhyRow[];
  /** 你可以改這一堂課時＝課程編號。 */
  edit: string | null;
};

/** 正在幫你做的事：同一種背景工作（影片轉檔、逐字稿、匯入…）合成一列。 */
export type Doing = {
  kind: string;
  label: string;
  /** 做完幾件、一共幾件（這一批）。 */
  done: number;
  total: number;
  /** 還沒做完、停下來等人看的。 */
  bad: number;
  note: string;
  since: string;
};
/** 網站狀態那張小卡。null＝現在還不知道（剛開站、還沒有人用）。 */
export type SiteState = { /** 打開首頁要幾秒（今天會員手機上量到的，一半的人比這個快）。 */ openSec: number | null; /** 今天的錯誤有幾次。 */ errors: number; /** 今天多花多少錢（台幣，不含固定月費）；還沒記到＝null。 */ cost: number | null };
export type TodayPage = {
  /** 還有幾件要你決定。 */
  n: number;
  groups: TodoGroup[];
  /** 現在讀不到的是哪幾種（不可以說成「都處理完了」）。 */
  down: string[];
  /** 主動提醒裡現在有狀況的（只有超級管理員看得到）。 */
  alerts: WatchItem[];
  doing: Doing[];
  site: SiteState | null;
};

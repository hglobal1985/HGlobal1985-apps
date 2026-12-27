/**
 * 每款 App 接會員中心用的函式（docs/new/04-會員.md）。
 * 名冊（Roster）只查不改；要改資料一律叫會員中心（IdClient），由會員中心自己核對是誰、有沒有權限。
 */
import type { Card, MemberKind, RankStep, Role, RoleCode, Unit, Viewer } from "../../shared/src/member.ts";
export type { Card, MemberKind, RankStep, Role, RoleCode, Unit, Viewer };

/** 內部連線（Cloudflare 的 service binding）；測試時用一個有 fetch 的物件代替。 */
export type Binding = { fetch(input: string, init?: RequestInit): Promise<Response> };

export type ViewerAnswer = {
  card: Card;
  needsSetup: boolean;
  waiting: string[];
  /** 他挑的獎章樣式（只改變他自己看到的）；null＝用預設的。 */
  badgeSet: string | null;
  /** 是協助窗口。 */
  helper?: true;
  /** 這個時間以前建立的登入一律無效（強制登出、停用）；沒有就是 null。 */
  signedOutBefore: string | null;
  /** 被單獨登出的登入編號（最近 90 天）。 */
  signedOut: string[];
  at: string;
};
export type RosterFilter = {
  kinds?: MemberKind[];
  /** 至少這個獎銜高度。 */
  minLevel?: number;
  maxLevel?: number;
  units?: string[];
  roles?: RoleCode[];
  /** 名字、代碼的一部分。 */
  text?: string;
  /** 還沒註冊的人名簿也要。 */
  unregistered?: boolean;
  /** 上一頁最後一位的編號。 */
  after?: string | null;
  /** 一次最多幾位（1～500，預設 100）。 */
  limit?: number;
};
export type RosterPage = { cards: Card[]; next: string | null; total: number | null; at: string };
export type Team = {
  /** 往上：離自己最近的在前面。 */ up: string[];
  /** 自己帶的（直接）。 */ down: string[];
  /** 整個團隊（含間接）。 */ all: string[];
  /** 會後會的上線（會員編號）；沒填、只填了還認不出是誰的名字、不固定都是 null。 */ meeting: string | null;
  /** 同一個會後會小組的人（填同一位上線的，加上那一位；聊天的「會後會」）。不含自己；沒有就是空的。 */ group: string[];
  at: string;
};
/** 沒填是 null；填「無、不知道、不固定」就是那幾個字；夫妻寫成「甲&乙」。 */
export type UplineNames = { platinum: string | null; diamond: string | null };
export type RoleRow = Role & { member: string };
export type RosterEvent = {
  /** 只會變大的號碼；下次從這裡接著問。 */
  seq: number;
  kind: "signout" | "off" | "on" | "merged" | "split" | "deleted" | "card" | "role" | "unit" | "notice";
  member: string | null;
  /** merged：併到哪個帳號；split：合併錯了拆回來，原本併到哪個帳號；signout：哪一筆登入（沒有＝全部）；off：leave＝刪除帳號、還可以回來（沒有＝停用）；on：back＝刪除以後回來了、bare＝回來了但當初是管理員刪的，權限不恢復（沒有＝解除停用）；unit：哪一個單位。 */
  other: string | null;
  at: string;
};

/** 公開代碼是誰的：夫妻共用編號時兩位（照編號排）；沒有人是空的。code＝這個代碼換過了，網址要改成這一個。 */
export type CodeAnswer = { members: string[]; code: string | null; /** 夫妻換過誰是 -1：以前分享的東西也可能是這一位的。 */ mate?: string };

export interface Roster {
  /** 我是誰。null＝名冊明確說沒有這個人；問不到會丟出 RosterDown。 */
  viewer(id: string): Promise<ViewerAnswer | null>;
  /** 一批名片（自動分批，記 60 秒）。找不到的不在結果裡＝暫時不知道，不可以當成沒有這個人。 */
  cards(ids: Iterable<string | null | undefined>): Promise<Map<string, Card>>;
  card(id: string): Promise<Card | null>;
  filter(f: RosterFilter): Promise<RosterPage>;
  /** 找人（含還沒註冊、只在人名簿裡的）：給編號或名字的一部分，最多 100 位。 */
  people(f: { ids?: string[]; text?: string; limit?: number }): Promise<Card[]>;
  units(): Promise<Unit[]>;
  /** 已經併進別的單位的舊編號，會給併進去的那一個。 */
  unit(id: string): Promise<Unit | null>;
  ranks(): Promise<RankStep[]>;
  team(id: string): Promise<Team>;
  /** 一次查很多人的上手白金、上手鑽石（會員編號 → 名字）。只給後台的名單匯出和審核用，畫面上不要給一般會員看。 */
  lines(ids: string[]): Promise<Map<string, UplineNames>>;
  roles(f?: { unit?: string; role?: RoleCode }): Promise<RoleRow[]>;
  /** /TW1234567、/TW1234567-1 是誰（記 60 秒）。 */
  byCode(code: string): Promise<CodeAnswer>;
  events(after: number, limit?: number): Promise<RosterEvent[]>;
}
/** 名冊窗口問不到（太慢、壞掉）。呼叫的人要當成「暫時不知道」。 */
export class RosterDown extends Error {}

/** 叫會員中心做事。token＝這個人手上的登入憑證，原樣交給會員中心核對。 */
export interface IdClient {
  call<T = unknown>(path: string, body?: unknown, token?: string | null): Promise<T>;
  /** 原樣轉送（前台的 /api/v3/id/* 用）。 */
  forward(path: string, req: Request, token: string | null): Promise<Response>;
}
/** 會員中心回的錯誤：狀態、代碼、給會員看的一句話。 */
export class IdError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** 登入成功後會員中心給 App 的東西：App 自己存一份抄本，再把 token 放進 Cookie。 */
export type NewSession = { sid: string; token: string; answer: ViewerAnswer };

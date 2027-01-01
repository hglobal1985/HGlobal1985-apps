/**
 * 會員名片的格式：名冊窗口給、每款 App 都照這份用（docs/new/04-會員.md）。
 * 電話、生日、信箱不在這裡；那些只有會員中心拿得到，App 用完就丟。
 */

/** 會員的三種身分。沒有安麗會員的、還沒通過中心審核的、其他團隊的事業經營者，都算「無安麗會員」這一組。 */
export const KINDS = ["partner", "consumer", "outsider"] as const;
export type MemberKind = (typeof KINDS)[number];
export const KIND_LABEL: Record<MemberKind, string> = { partner: "安麗事業經營者", consumer: "安麗會員消費者", outsider: "無安麗會員" };
/**
 * 「誰能看」分四種（杜杜龍 2026-12-30）：會員的三種，加上還沒登入的人。
 * 只有「看得到什麼」用這四種；名片、審核、群發的對象是會員，照舊三種。
 */
export const WATCH_KINDS = [...KINDS, "guest"] as const;
export type WatchKind = (typeof WATCH_KINDS)[number];
export const WATCH_LABEL: Record<WatchKind, string> = { ...KIND_LABEL, guest: "公開免登入" };
/** 這個人看東西時算哪一種；null＝還沒登入。 */
export const watchKindOf = (v: Pick<Card, "kind"> | null | undefined): WatchKind => v?.kind ?? "guest";

/** 職務：原本的八種（2026-12-25 決定不變），加上「主編」（杜杜龍 2026-12-28；12-29 改名，原本叫總編輯）。 */
export const ROLE_CODES = ["super_admin", "secretary", "reviewer", "president", "chief", "course", "sound", "ticket", "activity"] as const;
export type RoleCode = (typeof ROLE_CODES)[number];
export const ROLE_LABEL: Record<RoleCode, string> = {
  super_admin: "超級管理員",
  secretary: "總部秘書",
  reviewer: "審核員",
  president: "會長",
  chief: "主編",
  course: "課務",
  sound: "音控",
  ticket: "票務",
  activity: "活動",
};
/** unit＝負責的中心編號；總部的職務（超級管理員、總部秘書）是 null。 */
export type Role = { role: RoleCode; unit: string | null };

/** branch＝別的系統底下的中心（安麗公司的各個國家，杜杜龍 2027-01-01）：會員中心登記的是 center，行動大學讀的時候換成這一種（kernel/unit-names.ts），才不會被當成教育中心。 */
export type UnitKind = "hq" | "system" | "center" | "group" | "branch";
/** 組織裡的一個單位。id 永遠不變，名字可以改。 */
export type Unit = {
  id: string; kind: UnitKind; name: string; parent: string | null; pos: number; active: boolean;
  /** 併進來的舊單位編號：以前分享的網址、舊資料裡寫的是它們；沒有併過就沒有這一欄。 */
  was?: string[];
  /** 會員中心登記的全名（後面帶數字代碼）；行動大學的 name 已經拿掉代碼，兩個不一樣才有這一欄。 */
  full?: string;
};

/** 獎章圖：畫面只顯示 top～bottom、left～right 這一塊；ref＝同一套獎章裡最高那張的高度（縮放基準）；plate＝獎章本身沿斜邊量的寬度、display＝它要顯示多寬（以基準寬 48 換算）。 */
export type Badge = { url: string; width: number; height: number; top: number; bottom: number; left?: number; right?: number; plate?: number; display?: number; full?: { left: number; top: number; right: number; bottom: number }; ref: number };
/** 獎銜階梯的一階。level 越大越高，0＝沒有獎銜。 */
export type RankStep = { code: string; name: string; short: string; level: number; badge: Badge | null };

/** 沒填本名、登入帳號也沒給名稱的會員顯示的。沒填本名的先顯示登入帳號的名稱（杜杜龍 2026-12-27），資料庫的 persons.display 算好。 */
export const NEW_NAME = "新朋友";
/** 連名字都沒有留下來的人（2026-12-27 以前刪除帳號的）：會員中心的空殼寫的是這幾個字。 */
export const GONE_NAME = "已刪除的會員";
/** 永久清除以後，聊過的對話還留不留他的名字（杜杜龍 2026-12-27：留）。App 商店哪一天要求連名字都清掉，改成 false：會員中心、聊天室都照這一個。 */
export const KEEP_GONE_NAME: boolean = true;
/**
 * 刪除帳號以後，幾天內用同一個登入方式回來就全部恢復（後台可以改）。
 * forever＝不限天數（杜杜龍 2026-12-27 定的預設：什麼時候回來都接得上）；0＝刪除就馬上永久清除；自己訂天數最多 most 天。
 * 不管設成什麼，刪除那一頁一定要有「立刻永久刪除」：App 商店和個資法要求會員隨時可以真的刪掉。
 */
export const KEEP_DAYS = { forever: -1, normal: -1, some: 90, most: 3650 };
/** 不限天數的人，「什麼時候永久清除」寫這一刻：排程照日期清，永遠輪不到。 */
export const NO_END = "9999-12-31T00:00:00.000Z";
/** 只有一位（王老師本人），標在後台的膠囊；沒有開關，誰都不能加、不能拿掉（杜杜龍 2026-12-27）。 */
export const FOUNDER_LABEL = "寰宇系統創辦人";

/** 任何人看得到的名片。 */
export type Card = {
  /** 會員編號（系統內部的固定編號；不是安麗的會員編號）。 */
  id: string;
  /** 個人頁網址用的代碼（例 TW1234567）；沒有就是 null。 */
  code: string | null;
  name: string;
  /** 還沒填本名：name 是登入帳號上的名稱，只能拿來顯示，不可以當真名存、拿去比對；要不要標「未填本名」也看它。 */
  noName?: true;
  avatar: string | null;
  /** 大頭照是自己上傳的（登入帳號帶來的 LINE、Google 照片沒有這個）：有上台照片的人，要用哪一張就看它。 */
  own?: true;
  kind: MemberKind;
  /** 獎銜代碼；沒有獎銜是 null。 */
  rank: string | null;
  rankName: string | null;
  rankLevel: number;
  badge: Badge | null;
  /** 已經通過審核的中心。 */
  center: { id: string; name: string } | null;
  system: string | null;
  /** 傳統職業（顯示用，不是權限）。 */
  titles: string[];
  roles: Role[];
  /** 寰宇系統創辦人：只有一位，沒有開關（FOUNDER_LABEL）。 */
  founder: boolean;
  /** 配偶的會員編號。 */
  spouse: string | null;
  /** 加入安麗的日期 YYYY-MM-DD，會員自己填的（算年資）。 */
  since: string | null;
  /** 寰宇帳號是哪一天建立的 YYYY-MM-DD（課程由免費改成收費時，以前就在的會員照樣直接看）。 */
  joined?: string;
  /** false＝人名簿裡還沒註冊的人（上過台、但還沒有自己的帳號）。 */
  registered: boolean;
  /** off＝停用；gone＝已刪除或已併入別的帳號。 */
  state: "ok" | "off" | "gone";
  /** 名片有任何改變就加一。 */
  ver: number;
};

/** 正在使用的這個人。 */
export type Viewer = Card & {
  /** 登入編號。 */
  sid: string;
  /** 會員中心這一刻沒有回答，用的是最後一次的名片：可以照常看，但不能改資料、不能管理；也不可以說他沒有權限。 */
  unsure: boolean;
  /** 還沒填第一次的資料（名字、身分）。 */
  needsSetup: boolean;
  /** 正在等審核的欄位代碼（center、rank）。 */
  waiting: string[];
  /** 他挑的獎章樣式，只改變他自己看到的；null＝預設的。 */
  badgeSet: string | null;
  /** 有人請他幫忙看幾位會員的資料（協助窗口）：設定裡多一列「我負責的會員」。 */
  helper?: true;
  /** 超級管理員正在用這個人的身分看畫面（只能看）；by＝真正登入的人。 */
  viewAs?: { by: string };
};

/** 是不是寰宇系統的人。名冊裡的正式名字是「寰宇」；以前也有人寫成 H-Global1985。 */
export const inOurSystem = (c: Pick<Card, "system"> | null | undefined): boolean => !!c?.system && /寰宇|h-?global/i.test(c.system);

type Has = Pick<Card, "roles">;
export const isSuper = (v: Has | null | undefined): boolean => !!v?.roles.some((r) => r.role === "super_admin");
/** 總部（超級管理員、總部秘書）：每個中心都管得到。 */
export const isHq = (v: Has | null | undefined): boolean => !!v?.roles.some((r) => r.role === "super_admin" || r.role === "secretary");
/** 總部以外、要指定負責哪一個中心的職務。 */
export const CENTER_ROLES: readonly RoleCode[] = ["president", "chief", "reviewer", "course", "sound", "ticket", "activity"];
/**
 * 手上的 have 算不算 want。主編＝所屬中心的全部權限：中心的每一種職務能做的，他都能做
 * （杜杜龍 2026-12-28）。「誰可以指派誰」不看這裡，看 grantable()。
 */
export const covers = (have: RoleCode, want: RoleCode): boolean => have === want || (have === "chief" && CENTER_ROLES.includes(want));
export const holds = (r: Pick<Role, "role">, want: readonly RoleCode[]): boolean => want.some((w) => covers(r.role, w));
/** 有沒有這個職務；給了 unit 就要剛好是那個中心的（總部的人一律算有）。 */
export function hasRole(v: Has | null | undefined, roles: RoleCode | readonly RoleCode[], unit?: string | null): boolean {
  if (!v) return false;
  if (isHq(v)) return true;
  const want = typeof roles === "string" ? [roles] : roles;
  return v.roles.some((r) => holds(r, want) && (unit === undefined || (unit !== null && r.unit === unit)));
}
/** 這個人負責的中心編號（總部的人是 null＝全部）。 */
export function unitsOf(v: Has | null | undefined, roles: readonly RoleCode[] = ["president", "reviewer", "course", "sound", "ticket", "activity"]): string[] | null {
  if (isHq(v)) return null;
  return [...new Set((v?.roles ?? []).filter((r) => holds(r, roles) && r.unit).map((r) => r.unit!))];
}

/** 一個人可以指派、拿掉哪些職務；units＝只能動這幾個中心的（null＝不限）。 */
export type Grant = { roles: readonly RoleCode[]; units: string[] | null };
/**
 * 超級管理員：全部。總部秘書：中心的職務。
 * 會長：自己中心的主編和其他中心職務；主編：自己中心的其他職務（不能動主編和會長）。
 * 會長、主編換了中心就管不到原本那一個。
 */
export function grantable(v: (Has & Pick<Card, "center">) | null | undefined): Grant {
  if (isSuper(v)) return { roles: ROLE_CODES, units: null };
  if (isHq(v)) return { roles: CENTER_ROLES, units: null };
  const unit = v?.center?.id;
  const mine = new Set((v?.roles ?? []).filter((r) => unit && r.unit === unit).map((r) => r.role));
  const top: readonly RoleCode[] = mine.has("president") ? ["president"] : mine.has("chief") ? ["president", "chief"] : [];
  return top.length ? { roles: CENTER_ROLES.filter((r) => !top.includes(r)), units: [unit!] } : { roles: [], units: [] };
}

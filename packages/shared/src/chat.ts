/** 聊天：前後端共用的格式、數字和小規則（通知在 talk.ts、雲端檔案在 space.ts）。 */
import type { Card } from "./member.ts";
import { passCodeOf, PERSON_CODE } from "./pass.ts";
import { clip } from "./text.ts";

/** 寰宇總部：不是某個人，是一個角色。會員寫給它，每一位秘書都看得到、都能回；換人擔任，對話都還在。 */
export const HQ_ID = "@secretary";
export const HQ_NAME = "寰宇總部";
/** 擔任秘書的人看到的那一列（會員寫給總部的訊息都在裡面）。 */
export const HQ_BOX_NAME = "寰宇總部廣播系統";
/** 「@」開頭的是角色，不是會員：不可以加好友、不可以當名片傳。 */
export const isChatRole = (id: string): boolean => id.startsWith("@");

export const CHAT_TEXT_MAX = 5000;
/** 自己可以釘選幾個（寰宇總部本來就固定在最上面，不算）。 */
export const CHAT_PIN_MAX = 5;
/** 清單一頁幾個對話、聊天室一頁幾則訊息。 */
export const CHAT_PAGE = 30;
export const CHAT_MSG_PAGE = 40;
/** 一次分享最多幾則、給幾位、附的話最長幾個字。 */
export const CHAT_SHARE_MAX = { items: 20, people: 500, note: 2000 } as const;

export const CHAT_KINDS = ["text", "image", "video", "file", "link", "contact"] as const;
export type ChatKind = (typeof CHAT_KINDS)[number];

/** 上方膠囊。「中心」原地再按一次＝會後會。 */
export const CHAT_TABS = ["all", "friend", "center", "amg", "up", "down"] as const;
export type ChatTab = (typeof CHAT_TABS)[number];
export const CHAT_TAB_LABEL: Record<ChatTab, string> = { all: "全部", friend: "好友", center: "中心", amg: "會後會", up: "上線", down: "下線" };
/** 自己可以把人加進去的分類（長按名單）。 */
export const CHAT_OWN_TABS = ["friend", "center", "up", "down"] as const;
export type ChatOwnTab = (typeof CHAT_OWN_TABS)[number];
export type ChatSort = "new" | "old" | "unread" | "read";

/** 聊天的對象：可以直接交給 Avatar、PersonRow。 */
export type ChatPeer = Pick<Card, "id" | "name" | "avatar" | "code" | "rankName" | "badge" | "center" | "registered">;
export const HQ_PEER: ChatPeer = { id: HQ_ID, name: HQ_NAME, avatar: null, code: null, rankName: null, badge: null, center: null, registered: true };

/** 清單上的一列。 */
export type ChatRow = {
  /** 對話編號；null＝還沒聊過（點了用會員編號開）。 */
  id: number | null;
  peer: ChatPeer;
  /** 最後一則的預覽；mine＝是我傳的。 */
  text: string;
  mine: boolean;
  /** 最後一則的時間；還沒聊過的好友是加好友的時間；都沒有是空的。 */
  at: string;
  unread: number;
  pinned: boolean;
  /** 對方開了手機通知（頭像旁的鈴鐺）。 */
  bell: boolean;
  /** 總部信箱才有：對方看過總部最新那一則了沒。 */
  seen?: boolean;
  /** 在哪些分類裡：auto＝系統自動分的（不能移出）、own＝自己加的。 */
  auto: ChatOwnTab[];
  own: ChatOwnTab[];
};
/** 清單最上面那三位 AI助理：網友留言、報名與審核、LINE。 */
export type ChatHelper = { key: "comment" | "task" | "line"; name: string; text: string; at: string; unread: number };
export const HELPER_NAME: Record<ChatHelper["key"], string> = { comment: "AI助理(網友留言)", task: "AI助理(報名與審核)", line: "AI助理(LINE)" };

/** 聊天首頁。往下翻（帶 after）的時候只有 items、next。 */
export type ChatHome = {
  /** 這份清單的版本；下次帶 ?v= 來問，沒有變化就只回 { same: true, v }。 */
  v: string;
  same?: false;
  items: ChatRow[];
  next: string | null;
  /** 釘選的（最多 5 個）。 */
  pins?: ChatRow[];
  /** 每一個分類各有幾則還沒讀。 */
  unread?: Record<ChatTab, number>;
  /** 「全部」最上面固定的那幾列；用總部身分看的時候沒有。 */
  top?: {
    hq: ChatRow;
    /** 擔任秘書的人才有：會員寫給總部的。 */
    box: { text: string; at: string; unread: number } | null;
    helpers: ChatHelper[];
    /** 「中心」那一顆一開始就顯示「會後會」。 */
    amgFirst: boolean;
  };
};
export type ChatHomeAnswer = ChatHome | { same: true; v: string };

/** 訊息裡的檔案：傳的人自己的雲端檔案，聊天只記編號、不存第二份。gone＝已經刪掉了。 */
export type ChatFile = {
  id: string;
  name: string;
  kind: "image" | "video" | "audio" | "file" | "link";
  size: number;
  gone?: true;
  /** 有時效的網址；還在處理的影片沒有 url。 */
  url?: string;
  thumb?: string;
  /** 寬÷高。 */
  ratio?: number;
  seconds?: number;
  /** 外面的影片（YouTube…）或連結。 */
  link?: string;
};
export type ChatReply = { /** 0＝原本那一則已經不在了。 */ seq: number; name: string; text: string };
export type ChatMsg = {
  /** 這個聊天室裡的第幾則；一定從小到大。 */
  seq: number;
  mine: boolean;
  kind: ChatKind;
  /** 收回的一律是空的。 */
  body: string;
  at: string;
  recalled?: true;
  reply?: ChatReply;
  file?: ChatFile;
  /** 好友名片。 */
  person?: ChatPeer;
  /** 廣播的第幾次（只有發的人看得到，用來整批收回）。 */
  bc?: number;
  /** 用總部身分看的時候：是哪一位秘書傳的（會員那邊看不到）。 */
  by?: string;
  /** 傳的人自己取的編號：連上線後重送也只會有一則。 */
  cid?: string;
};
/** 要傳的一則：text、file（自己的雲端檔案）、person（好友名片）三選一。cid 由手機取，連上線後重送也只會有一則。 */
export type ChatDraft = { cid?: string; text?: string; file?: string; person?: string };
/** 一頁訊息。items 舊的在前、新的在後。 */
export type ChatPage = {
  id: number;
  peer: ChatPeer;
  items: ChatMsg[];
  /** 上面還有更舊的。 */
  more: boolean;
  /** 最後一則是第幾則、我讀到第幾則、對方讀到第幾則。 */
  last: number;
  read: number;
  peerRead: number;
  /** 帶 after 來問時：最近被收回、被刪掉的編號（手上有的要換掉、拿掉）。 */
  recalled: number[];
  erased: number[];
  /** 這間重新編號過幾次（兩個帳號合併時）：和手上存的不一樣，就整份丟掉重抓。 */
  era: number;
  pinned: boolean;
  bell: boolean;
};
export type ChatSearch = {
  people: ChatRow[];
  msgs: { id: number; peer: ChatPeer; seq: number; text: string; at: string }[];
  /** 秘書才有：可以用總部身分直接聊的會員（全部會員裡找）。 */
  members?: ChatPeer[];
};
/** 網址的預覽小卡；沒有內容就不畫。 */
export type ChatLink = { url: string; title: string; site: string; image: string | null };

/** 即時送過來的事。c＝哪一個對話；as＝"sec" 表示是總部那邊的；u＝那一邊現在一共幾則未讀。 */
export type ChatEvent =
  | { t: "msg"; c: number; as?: "sec"; m: ChatMsg; peer: ChatPeer; u?: number }
  | { t: "fix"; c: number; as?: "sec"; m: ChatMsg; u?: number }
  | { t: "gone"; c: number; as?: "sec"; seqs: number[]; u?: number }
  | { t: "read"; c: number; as?: "sec"; /** true＝我自己在別支手機看過了；false＝對方看過了。 */ me: boolean; seq: number; u?: number }
  | { t: "list" };
/** 一次送來的一包：v＝清單的新版本（和手上的版本對得起來，就不用再重抓清單）。 */
export type ChatPacket = { v: string; list: ChatEvent[] };

/** 清單、引用、手機通知上顯示的一行預覽。 */
export function chatPreview(m: { kind: string; body: string; name?: string }): string {
  if (m.kind === "image") return "傳送了照片";
  if (m.kind === "video") return "傳送了影片";
  if (m.kind === "file") return "傳送了檔案";
  if (m.kind === "contact") return `傳送了聯絡資訊：${clip(m.body, 40)}`;
  return clip(m.body.replace(/\s+/g, " ").trim(), 60);
}

/** 沒有會員編號的人用的短碼（條碼內容）。 */
const SHORT_CODE = /^[A-Z2-9]{10}$/;
export type FriendCode = { code: string } | { short: string };
/**
 * 從掃到的條碼、貼上的網址或手打的編號，認出要加誰。新網址 /chat/TW…，
 * 舊的 /chat/add?TW…、/chat/add?c=短碼 永遠有效；通行證的條碼也認得。認不出來回 null。
 */
export function friendCodeOf(input: string): FriendCode | null {
  let s = input.trim();
  const url = /^(?:https?:\/\/[^/\s]+)?\/chat\/(?:add\/?\?|add\/)?([^\s#]*)$/i.exec(s);
  if (url) s = url[1]!;
  try {
    s = decodeURIComponent(s);
  } catch {
    /* 照原樣 */
  }
  s = s.replace(/^c=/i, "").replace(/[&?/].*$/, "").replace(/=$/, "").trim();
  if (PERSON_CODE.test(s)) return { code: s.toUpperCase() };
  if (SHORT_CODE.test(s.toUpperCase())) return { short: s.toUpperCase() };
  // 掃的是通行證（個人頁的網址）：同一張條碼也可以拿來加好友
  const pass = passCodeOf(input);
  return pass ? { code: pass } : null;
}
/** 自己的加好友網址：有會員編號就用編號，沒有才用短碼。 */
export const friendUrl = (site: string, me: { code: string | null; short: string }): string => (me.code ? `${site}/chat/${me.code}` : `${site}/chat/add?c=${me.short}`);

// ── 群發（廣播） ────────────────────────────────────────────────

/** 附件最多幾個；每一類條件最多選幾個；最多提前多久預約。 */
export const BC_MAX = { parts: 10, picks: 50, days: 365 } as const;
/** 篩選條件：同一類選好幾個＝符合其中一個；不同類都有選＝每一類都要符合；全部不選＝全體會員。 */
export const BC_FILTERS = ["units", "ranks", "systems", "years", "roles", "kinds"] as const;
export type BcFilterKey = (typeof BC_FILTERS)[number];
export type BcFilter = Record<BcFilterKey, string[]>;
export const BC_FILTER_LABEL: Record<BcFilterKey, string> = { units: "中心", ranks: "獎銜", systems: "培訓系統", years: "加入年份", roles: "職務", kinds: "身分" };
/** 「有填就算」：例如職務選這個＝所有有職務的人。 */
export const BC_ANY = "*";
export const noFilter = (): BcFilter => ({ units: [], ranks: [], systems: [], years: [], roles: [], kinds: [] });
/** 用哪個身分發：me＝自己、hq＝寰宇總部（只有秘書可以）。 */
export type BcSender = "me" | "hq";
/** 附件：雲端檔案（id）或一位好友的名片（contact）。 */
export type BcPart = { kind: ChatKind; id: string; name: string };
export type BcDraft = { sender: BcSender; body: string; parts: BcPart[]; filter: BcFilter; /** 預約的時間（ISO）；不寫＝馬上發。 */ sendAt?: string | null };
export type BcRow = {
  id: number;
  /** sched＝預約中、live＝已發出、erased＝已收回、off＝預約取消了。 */
  state: "sched" | "live" | "erased" | "off";
  sender: BcSender;
  by: string;
  body: string;
  parts: BcPart[];
  /** 給誰：一行字（「新竹中心、台中中心；鑽石」）。 */
  to: string;
  total: number;
  /** 看過幾位、已經放進幾位的聊天室、響了幾位的手機。 */
  readN: number;
  putN: number;
  pushN: number;
  at: string;
  sendAt: string;
  liveAt: string | null;
  editedAt: string | null;
  /** 收回後還在從大家的聊天室拿掉。 */
  sweeping: boolean;
};
/** 篩選條件每一類有哪些可以選、各有幾位；all＝全體會員幾位。 */
export type BcOptions = Record<BcFilterKey, { id: string; label: string; n: number }[]> & { all: number };
export type BcAccess = { /** 可以用哪些身分發；空的＝不能發，why 說原因。 */ senders: BcSender[]; why: string };
/** 沒有設定職務的人打開群發頁時看到的說明。 */
export const BC_NO_ROLE = "群發只開放給已經設定「中心職務」的夥伴（例如會長、秘書、審核員、音控、小編）。你目前還沒有被設定中心職務，所以不能使用；需要的話請洽你的中心會長或總部秘書幫你設定。";
/** 誰看過、誰還沒看。 */
export type BcReaders = { items: { peer: ChatPeer; at: string | null }[]; next: string | null };

/** 後台：擔任總部秘書（聊天的窗口）的人、哪些中心一開始就顯示「會後會」。 */
export type ChatAdmin = { secretaries: ChatPeer[]; /** 還沒指定過：現在這幾位是「總部秘書」職務的人。 */ auto: boolean; amg: { units: string[]; ver: number }; /** 可以選的中心。 */ centers: { id: string; name: string }[] };

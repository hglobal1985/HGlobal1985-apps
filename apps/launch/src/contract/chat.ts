/**
 * 聊天（杜杜龍 2026-12-18；底部選單「通知」改成「聊天」）。規則見 docs/rules/chat.md。
 * 資料放在獨立資料庫 learn-chat（migrations-chat/），清單與聊天室都是「一次只讀一頁」。
 */
/** 第二列的分類（順序固定，杜杜龍指定）。 */
export const CHAT_TABS = ["all", "friend", "center", "amg", "up", "down", "comment", "system", "line"] as const;
export type ChatTab = (typeof CHAT_TABS)[number];
export const CHAT_TAB_LABEL: Record<ChatTab, string> = { all: "全部", friend: "好友", center: "中心", amg: "會後會", up: "上線", down: "下線", comment: "AI助理(網友留言)", system: "AI助理(報名與審核)", line: "AI助理(LINE)" };
/** 對方和我的關係（可以同時好幾種）：1 好友、2 同中心、4 上線、8 下線。 */
export const CHAT_REL = { friend: 1, center: 2, up: 4, down: 8, /** 同一個會後會小組（杜杜龍 2026-12-18；只從會員中心即時算，不存）。 */ amg: 16 } as const;
/** 名單長按可以自己歸類的四種分類（杜杜龍 2026-12-22；只影響自己看到的分類）。 */
export const CHAT_TAG_TABS = ["friend", "center", "up", "down"] as const;
export type ChatTagTab = (typeof CHAT_TAG_TABS)[number];
export const CHAT_TEXT_MAX = 5000;
/** 釘選最多 5 個（杜杜龍指定）。 */
export const CHAT_PIN_MAX = 5;
export const CHAT_PAGE = 30;
export const CHAT_MSG_PAGE = 40;
/** 清單的篩選：time＝依時間（預設）、unread＝只看未讀、read＝只看已讀。 */
export type ChatFilter = "time" | "old" | "unread" | "read";

export type ChatPerson = { sub: string; name: string; avatarUrl: string | null; center: string; rankLabel: string; /** 和我的關係（CHAT_REL 相加；含我自己歸類的）。 */ rel: number; /** 其中只因為「我自己長按歸類」才有的（CHAT_REL 相加），可以自己拿掉；系統算出來的不能拿掉。 */ tag?: number; /** 獎銜獎章圖（看的人自己選的樣式；疊在頭像右上角，杜杜龍 2026-12-18）。 */ badge?: ChatBadge; /** 這位會員有沒有任何裝置開著推播（會收到通知欄訊息；杜杜龍 2026-12-18）。 */ push?: boolean; /** 加好友的時間（只有好友名單帶；聊天清單裡還沒聊過的新好友照這個時間排，杜杜龍 2026-12-18）。 */ friendAt?: string };
/** 頭像右上角的獎銜獎章圖。 */
export type ChatBadge = { url: string; art: import("./members-courses.ts").RankBadgeArt | null };
export type ChatConv = { id: number; peer: ChatPerson; lastAt: string; lastText: string; lastMine: boolean; unread: number; pinned: boolean };
export type ChatUnread = Record<Exclude<ChatTab, "comment" | "system" | "line">, number>;
/** 聊天首頁。secretary＝「寰宇總部祕書」那一列（只有「全部」的第一頁有；固定排最前面、不能取消；id 0＝還沒聊過，點了才建立）；box＝我就是秘書時的秘書信箱未讀數。 */
export type ChatHome = { convs: ChatConv[]; next: string; unread: ChatUnread; secretary?: ChatConv; box?: { unread: number }; /** 「中心」膠囊一開始就顯示「會後會」（我的中心在後台「聊天：會後會優先的中心」名單裡；杜杜龍 2026-12-18）。 */ amgFirst?: boolean; /** AI助理(LINE) 沒看過的網址則數（杜杜龍 2026-12-20：紅色泡泡）。 */ line?: number };
/** contact＝聯絡人名片（杜杜龍 2026-12-19，仿 LINE「聯絡資訊」）：body＝傳送當下的名字，ref＝那位會員的編號。 */
export type ChatMsgKind = "text" | "image" | "video" | "file" | "link" | "contact";
/** 訊息裡的檔案：只存在傳送者自己的 Line雲端頻道（不存第二份）；gone＝傳送者已經把它從雲頻道刪掉了。網址是簽過名的短期網址。 */
export type ChatFile = { kind: "image" | "video" | "file"; name: string; mime: string; bytes: number; width: number; height: number; durationSec: number; url: string; thumbUrl: string | null; downloadUrl: string | null; gone?: boolean };
/** 回覆的是哪一則（送出當下的快照：誰傳的、內容預覽）。 */
export type ChatReply = { seq: number; name: string; text: string };
/** recalled＝傳送者收回了（畫面顯示「已收回訊息」；資料庫原文永久保留）。 */
export type ChatMsg = { seq: number; mine: boolean; kind: ChatMsgKind; body: string; at: string; file?: ChatFile; reply?: ChatReply; recalled?: boolean; /** 秘書信箱裡（多位秘書共用）：秘書送出的這則實際是哪一位傳的；會員看不到。 */ by?: string; /** 秘書信箱裡：這則是第幾次群發送出的（可以整批刪除）。 */ bc?: number; /** 聯絡人名片的那位會員（頭像、名字、中心、獎銜即時讀，不是傳送當下的快照；讀不到＝只有 body 的名字）。 */ contact?: ChatPerson };
/** 連結預覽（標題、預覽圖網址、網域）。 */
export type ChatLinkOg = { url: string; title: string; image: string | null; host: string };
/** 「寰宇總部祕書」這個角色在聊天裡的代號（不是會員編號）；對話跟著角色走，換人擔任紀錄都還在。 */
export const CHAT_SECRETARY = "@secretary";
export const CHAT_SECRETARY_NAME = "寰宇總部"; // 杜杜龍 2026-12-22 由「寰宇總部祕書」更名
/** 擔任秘書的人看到的那一列（所有會員寫給總部的訊息、群發入口）的名稱（杜杜龍 2026-12-22 由「秘書信箱」更名）；一般會員看不到。畫面文字一律用這個常數。 */
export const CHAT_SECRETARY_BOX_NAME = "寰宇總部廣播系統";
/** 後台「聊天秘書」設定頁。 */
export type ChatSecretaryInfo = { sub: string; name: string; avatarUrl: string | null };
/** 後台「聊天秘書」：可以多位（杜杜龍 2026-12-21），共用同一個秘書信箱。 */
export type ChatSecretaries = { secretaries: ChatSecretaryInfo[] };
export type ChatRoom = { id: number; peer: ChatPerson; msgs: ChatMsg[]; /** 對方讀到第幾則（我傳的訊息 seq ≤ 這個數字＝已讀）。 */ peerRead: number; /** 還有更舊的訊息。 */ more: boolean; /** 定時問新訊息時：最近被收回的訊息編號。 */ recalled?: number[]; /** 定時問新訊息時：最近被刪除的訊息編號（畫面直接拿掉，杜杜龍 2026-12-22）。 */ erased?: number[]; /** 第一次打開：對方的獎銜徽章圖（上方工具列用）。 */ /** 第一次打開：進來之前有幾則未讀（「以下為尚未閱讀的訊息」分隔列放在倒數第幾則對方訊息前面）、房間最後一則的編號。 */ unreadWas?: number; lastSeq?: number; peerBadge?: { url: string; art: { width: number; height: number; top: number; bottom: number; left?: number; right?: number; plate?: number; display?: number; ref?: number } | null; label: string } };
export type ChatFriends = { me: { code: string; /** 加好友網址用的會員編號代碼（TW9475831，夫妻 TW9475831-1；杜杜龍 2026-12-18）。沒有可用編號＝null，畫面先請他填。 */ publicCode?: string | null; name: string; avatarUrl: string | null }; friends: ChatPerson[]; center: ChatPerson[]; amg: ChatPerson[]; up: ChatPerson[]; down: ChatPerson[] };

/** 清單上的最後一則預覽（一行、最多 60 字）。 */
export const chatPreview = (kind: ChatMsgKind, body: string): string => (kind === "image" ? "傳送了照片" : kind === "video" ? "傳送了影片" : kind === "file" ? "傳送了檔案" : kind === "contact" ? `傳送了聯絡資訊：${body}` : body.replace(/\s+/g, " ").trim().slice(0, 60));
/** 加好友 QR 的內容：行動大學網址＋短碼（用手機相機掃也會打開 App）。 */
/** 會員編號代碼（國碼二碼＋數字，夫妻加 -1／-2）。 */
export const CHAT_MEMBER_CODE_RE = /^[A-Za-z]{2}\d{3,20}(?:-\d)?$/;
/**
 * 加好友網址（杜杜龍 2026-12-18）：`/chat/add?TW9475831`（後面直接接會員編號代碼）。
 * 舊的短碼網址 `/chat/add?c=短碼` 仍然有效（已經印出去、分享出去的條碼不會失效）。
 */
export const chatAddUrl = (origin: string, code: string) => (CHAT_MEMBER_CODE_RE.test(code) ? `${origin}/chat/${code.toUpperCase()}` : `${origin}/chat/add?c=${encodeURIComponent(code)}`);
/** 從掃到的內容取出代碼（整個網址或只有代碼都可以）：會員編號代碼（TW9475831）或舊的短碼。 */
export function chatCodeOf(scanned: string): string {
  const s = scanned.trim();
  const pub = /\/chat\/(?:add\?)?([A-Za-z]{2}\d{3,20}(?:-\d)?)(?=$|[&#=?/])/.exec(s);
  if (pub) return pub[1]!.toUpperCase();
  const m = /[?&]c=([A-Za-z0-9]{6,20})/.exec(s);
  return m ? m[1]! : CHAT_MEMBER_CODE_RE.test(s) ? s.toUpperCase() : /^[A-Za-z0-9]{6,20}$/.test(s) ? s : "";
}

/** 秘書群發（杜杜龍 2026-12-18）：篩選條件（空的＝不限）。獎銜、中心都選了＝兩個條件都要符合。 */
/** 群發的篩選（杜杜龍 2026-12-18）：中心、獎銜、培訓系統、加入年份；同一類複選＝符合其中一個，不同類都選＝每一類都要符合。 */
/** duties＝App 管理員職務、idents＝三種身份（杜杜龍 2026-12-22 新增）。每一類選「全部」存成 [CHAT_BC_ALL]＝這一類有任何一個值的人。 */
export type ChatBroadcastFilter = { ranks: string[]; centers: string[]; systems: string[]; years: string[]; duties: string[]; idents: string[] };
export const CHAT_BC_ALL = "*";
/** 三種身份（會員中心的 identity；名稱全站一致）。 */
export const CHAT_BC_IDENTS: Record<string, string> = { business: "安麗事業經營者", consumer: "安麗會員消費者", non_amway: "非安麗會員" };
/** App 管理員職務（會員中心指派的職務代碼 → 名稱）。 */
export const CHAT_BC_DUTIES: Record<string, string> = { super_admin: "超級管理員", secretary: "總部秘書", reviewer: "審核員", president: "會長", course: "課務", sound: "音控", ticket: "票務", activity: "活動" };
/** 群發附件（接在文字後面一則一則送）：檔案（自己 Line雲端頻道裡的）、課程教材／我的上台（文字＋網址）、好友名片。 */
export type ChatBroadcastPart = { kind: ChatMsgKind; body: string; ref?: string | null };
/** 群發一次最多幾個附件。 */
export const CHAT_BC_PARTS_MAX = 10;
/**
 * 一次群發的紀錄。v＝1 舊做法（一位一位複製）、2 新做法（只記一筆，會員打開 App 才放進對話）。
 * state：sched 預約中、live 已發出、erased 已收回。readN 已讀人數、pushN 推播送到幾台裝置（只有 v2 有意義）。
 */
export type ChatBroadcastRow = { id: number; body: string; ranks: string[]; centers: string[]; systems: string[]; years: string[]; duties: string[]; idents: string[]; total: number; sent: number; status: "running" | "done"; createdAt: string; byName: string; v: number; state: "sched" | "live" | "erased"; sendAt: string; liveAt: string; editedAt: string; readN: number; pushN: number; parts: ChatBroadcastPart[]; /** 已收回，正在從會員的聊天室一個一個清除（還沒清完）。 */ sweeping?: boolean };
/** 群發頁要的資料：全部人數、各獎銜／各中心人數（名錄裡有的）、最近的群發紀錄。 */
/** 誰能群發（聊天首頁右上角的群發圖示；不能用的人圖示灰色，按了顯示 why）。 */
export type ChatBroadcastAccess = { ok: boolean; asSec: boolean; why: string };
/** 聊天首頁搜尋結果：一則含有關鍵字的訊息。 */
/** 搜尋找到的人：convId＝已經有的對話（0＝還沒聊過）。 */
export type ChatFoundPerson = ChatPerson & { convId: number };
/** GET /chat/search：hits＝訊息；people＝人；secPeople＝我是秘書時，可以用寰宇總部身分聊天的會員（全部會員都找）。 */
export type ChatSearch = { hits: ChatSearchHit[]; people: ChatFoundPerson[]; secPeople?: ChatFoundPerson[] };
export type ChatSearchHit = { convId: number; seq: number; body: string; at: string; peer: ChatPerson };
export type ChatBroadcastInfo = { /** true＝用「寰宇總部祕書」身分；false＝用自己的身分（有中心職務的夥伴）。 */ asSec?: boolean; total: number; ranks: Record<string, number>; centers: Record<string, number>; systems: Record<string, number>; years: Record<string, number>; /** 各職務人數（null＝這次讀不到職務名單：只有超級管理員讀得到）。 */ duties: Record<string, number> | null; idents: Record<string, number>; list: ChatBroadcastRow[] };

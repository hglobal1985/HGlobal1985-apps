/**
 * 每個請求「拿會員身分來做什麼」（杜杜龍 2026-12-23，會員中心串接指令 2026-12-23.1 三、32）：
 * 會員中心暫時沒有回答（5xx、429、逾時）時，三種請求的處理不一樣——
 * - show　 ＝決定畫面（一般的讀取），或只動到自己的小事（已讀、按讚、我的清單、聊天、裝置設定…）：可以沿用 5 分鐘內最近一次查到的職務。
 * - content＝給看限定內容（報名紀錄、影片播放網址、下載…）：最近一次沒問到的話，這次要當場問到；問不到就不拿記得的職務放行，沒過關回「請稍後再試」。
 * - manage ＝看管理資料（後台、職務、審核、檔案總管…）：同上，而且問不到就整個先不回（免得回一份「你沒有權限」的空清單）。
 * - act　　＝寫入、管理動作：同 manage，而且職務資料超過 1 分鐘就重新確認。
 * 【新增網址時】一般不用動這裡：GET 預設 show、其他預設 act（比較嚴）。新的管理用 GET 不在 /admin 底下時加進 MANAGE，新的「看限定內容」的 GET 加進 CONTENT；
 * 只動到自己資料的寫入想在會員中心忙的時候也能用，加進 OWN（裡面不可以有需要職務、中心或獎銜才能做的事）。
 */
export type Need = "show" | "content" | "manage" | "act";

const MANAGE = /^\/(admin|staff-roles|central-reviews|assist|view-as|storage|files|my\/tasks|notice-log|chat\/broadcast)(\/|$)/;
const CONTENT = /^\/orders(\/|$)|\/(playback|captions|ticket|download)$/;

const OWN = new RegExp(
  `^\\/(${[
    "usage(\\/owner)?",
    "client-errors",
    "auth\\/\\w+",
    "me\\/(device|features|cc-style|quick|card|notification-settings|invite-start|badge-set|avatar(\\/google)?|central-profile|number-unknown|delete-account)",
    "push\\/.+",
    "mail\\/.+",
    "(course|series|center|lesson)-views(\\/.+)?",
    "cover-media\\/[^/]+\\/view",
    "notifications\\/.+",
    "my-lists(\\/.*)?",
    "(lessons|comments|locker\\/items|locker\\/comments)\\/[^/]+\\/like",
    "courses\\/[^/]+\\/hide-learning",
    "courses\\/[^/]+\\/lessons\\/[^/]+\\/(started|watch|complete)",
    "(center|course|series)-subscription",
    "channel\\/[^/]+\\/subscribe",
    "(reels|space)\\/(event|like)",
    "invite\\/visit",
    "chat\\/(convs\\/.+|forward-text|friends|open|tag)",
  ].join("|")})$`,
);

export function requestNeed(method: string, path: string): Need {
  if (method === "GET" || method === "HEAD") return MANAGE.test(path) ? "manage" : CONTENT.test(path) ? "content" : "show";
  return OWN.test(path) ? "show" : "act";
}

/**
 * 串接說明：給開發另一款 App 的人（多半是另一個 AI）看，照著做就能接上會員中心。
 * 內容由「App 登記」自動產生，網址公開，裡面沒有任何鑰匙。做法有改，版本就要跟著加（tests/handoff.test.ts 會擋）。
 */
import type { App } from "./apps.ts";
import { SCOPES } from "./registry.ts";

export const HANDOFF = { version: "2026-12-27.5", updated: "2026-12-27（台灣時間）" };

const list = (v: readonly string[]): string => v.join("、") || "（沒有）";
/** 查得到會員資料的接法都要守的規則：沒有照做，會員會莫名其妙被登出。（只用寰宇帳號登入的寫在 LOGIN） */
const RULES = [
  "## 一定要守的規則",
  "1. 只有會員中心明白說「登出了」（401）才算登出。5xx、429、逾時、斷線都是「暫時不知道」：照上一次的樣子繼續顯示，不可以請人重新登入，也不可以當成沒有權限。",
  "2. 登入永久有效：不要自己加期限，更新程式也不可以清掉手機裡存的登入。",
  "3. 只存會員編號。名字、頭像、中心、獎銜要用再問，不要抄一份在自己的資料庫；電話、生日、信箱永遠不可以存，也不可以寫進紀錄。",
  "4. 收到「刪除會員」要把這個人在你這裡的資料刪掉；收到「合併會員」要把舊編號的資料搬到新編號。",
  "5. 鑰匙只放在伺服器的機密變數，不可以出現在程式、對話、網頁裡。",
];
/** 認人、連結、合併：杜杜龍 2026-12-27 定的九條，每一款 App 都一樣。要改先問他。 */
const ACCOUNTS = [
  "## 認人、連結、合併帳號（每一款 App 的做法都要一樣）",
  "1. 認人只看會員中心給的固定會員編號（sub）。同一個人在同一個 App 的編號永遠不能變，也不能給別人重複使用。",
  "2. 不可以用姓名、Email 或電話自動合併帳號。原本就有你那邊帳號的人，先用原本的方式登入，再到「登入方式」自己連結。",
  "3. 要有「登入方式」頁面，讓已經登入的會員連結 Google、LINE、Apple、寰宇帳號。（登入全部走會員中心的 App，Google、LINE、Apple 是連在會員中心那邊，不用自己另外存一份。）",
  "4. 要連結的編號如果已經屬於另一個帳號，不要只顯示錯誤。會員這時登入著 A，又剛通過 B 的登入，就問他：「這是你的另一個帳號，要合併成一個嗎？」",
  "5. 畫面要列出留下哪個、併掉哪個、會搬什麼，並說明合併後不能分開。本人按同意才合併，按「先不要」就完全不動。",
  "6. 這個詢問 10 分鐘內有效、只能用一次，而且只限目前登入的這個人。",
  "7. 合併時，資料、點數明細和登入方式一起搬。一次性的贈送只算一次，領過的獎勵不能再領。",
  "8. 兩個都是正式帳號，或各自連了同一種登入的不同編號時，不自動合併，請會員聯絡管理員。",
  "9. 合併由各 App 在自己的資料庫完成，不需要把點數或使用紀錄傳給會員中心。",
  "參考實作：繁星回聲 https://echo.starry.phd",
  "",
];
/** 會員中心自己把兩個帳號合成一個時，編號會怎麼變。notice＝這一種接法會怎麼收到通知。 */
const MERGED = (login: boolean, notice: string[]): string[] => login ? [...UNTOLD, ""] : [
  "## 會員中心自己合併帳號時，編號會不會變",
  "- 只有超級管理員可以合併。留下來的那個編號不變；被併掉的那個人，下次登入拿到的是留下來的編號，所以他在你這裡的 sub 會變。",
  "- 被併掉的編號停用，不會給別人用。合併後七天內可以拆回，拆回時原本的編號會再回來。",
  ...notice,
  "",
];
const TOLD = [
  "- 通知：讀名冊的事件。`merged` 的 `member` 是被併掉的編號、`other` 是留下來的編號；拆回是 `split`。這是管理員確認過的，收到就照第 7 條把資料搬到留下來的編號，不用再問本人；搬了什麼要留紀錄，拆回時才還得回去。",
];
const UNTOLD = [
  "## 會員中心自己合併帳號時，編號不會變",
  "- 第一次給你的 sub 是哪個，以後就一直是那個；會員中心後來把他的兩個帳號合成一個，你拿到的還是原本的 sub，不用做任何事。",
  "- 只有一種例外：他的兩個帳號都登入過你的網站，後來才合併。這時一律給比較早的那個 sub，另外多給一欄 `previous_subs`（文字陣列，id_token 和 userinfo 都有）＝他在你這裡用過的其他編號；平常沒有這一欄。",
  "- 看到 `previous_subs` 要做的：你那邊只有其中一個編號有帳號，就直接登入那個帳號，並把 sub 也連上去；兩個都有帳號，就照第 4、5 條問本人要不要合併，按「先不要」就登入 sub 的那個帳號。這幾個編號是會員中心確認過的同一個人，不會是別人。",
  "- 管理員七天內可以拆回，拆回後兩個人各自拿回原本的 sub，`previous_subs` 也會消失，所以合併時搬了什麼要留紀錄。",
  "- 第一次看到的 sub，也可能是以前用別的方式登入過你網站的人：開新帳號的畫面要有一行小字「以前用過？用原本的方式登入，再連結寰宇帳號」（不要變成每個人都要回答的問題），連結時碰到剛開的新帳號，就照第 4 條問他要不要合併。",
];
const INSIDE = (id: string): string[] => [
  "## 怎麼接（同一個雲端帳號：內部連線）",
  "1. 伺服器加兩個內部連線（service binding）：`ID` 接 `hglobal-id` 的 `Internal`，`ROSTER` 接 `hglobal-roster` 的 `Roster`。資料不會經過公開網路，也不用鑰匙。",
  `2. 用 \`packages/member-kit\`：\`idClient(env.ID, { app: "${id}" })\` 管登入和本人的資料，\`rosterClient(env.ROSTER, { app: "${id}" })\` 查名片、團隊、職務、名單。`,
  "3. 登入：把人帶到會員中心的 `/go/line`、`/go/google`、`/go/apple`，轉回你登記的網址時帶著一次性代碼，用 `session/redeem` 換成登入。",
  "4. 每分鐘讀一次名冊的事件（登出、停用、合併、刪除、名片變了、通知），照著更新自己的登入抄本。",
];
const OUTSIDE = (id: string, issuer: string): string[] => [
  "## 怎麼接（別的雲端帳號：對外窗口）",
  "1. 請杜杜龍在後台「App 登記」發一把鑰匙，放進伺服器的機密變數 `HGLOBAL_KEY`。",
  `2. 用 \`packages/member-kit\`：\`const hg = outside({ url: "${issuer}", key: env.HGLOBAL_KEY })\`，再 \`idClient(hg, { app: "${id}" })\`、\`rosterClient(hg, { app: "${id}", wait: 4000 })\`，用法和內部連線一樣。`,
  "3. 開放的功能：登入用 `session/redeem`、`session/check`、`session/close`；名冊用 `viewer`、`cards`、`units`、`ranks`、`events`。名片上沒有的欄位用 `fields`（內容 `{ ids, fields }`）。其他的（找人、名單、團隊、職務）不開放，會回 404。",
  "4. 只查得到用過這款 App 的人；名片只有登記過的欄位有值，沒登記的那幾格是空的，不代表他沒有。電話、生日、信箱一律不給。",
  "5. 一次最多 100 位；一天查的人數有上限，超過回 429（`day_limit`），台灣時間早上 8 點重新算。名片記著一分鐘再問，不要每次打開頁面都問。",
  "6. 鑰匙不對、App 停用、超過上限都不是 401，會員不可以因此被登出。",
  `7. 不用這個套件也可以：每個請求帶標頭 \`x-hg-key\`（登入那幾支再帶 \`authorization: Bearer 登入串\`），\`POST ${issuer}/out/roster/<函式>\`、\`POST ${issuer}/out/id/<路徑>\`，內容是 JSON。`,
];
const LOGIN = (id: string, issuer: string, email: boolean): string[] => [
  "## 怎麼接（只用寰宇帳號登入）",
  "標準的 OpenID Connect：授權碼＋PKCE（S256）。",
  `- 設定網址：${issuer}/.well-known/openid-configuration`,
  `- client_id：${id}；不一定要有 client_secret：杜杜龍沒有在後台產生過，就用 none（靠 PKCE），產生過才要帶（網頁或手機程式不要放）`,
  email
    ? "- scope：`openid profile email`。會拿到固定編號（sub）、名字（name）、大頭照（picture）、登入信箱（email、email_verified）；中心、獎銜、電話都不會給。scope 沒寫 email 就不會有信箱。"
    : "- scope：`openid profile`。只會拿到固定編號（sub）、名字（name）、大頭照（picture）；中心、獎銜、電話、信箱都不會給。",
  ...(email ? ["- 信箱是他登入寰宇用的 Google、Apple 或 LINE 信箱，有些人沒有（就不會有這一欄），也可能是 Apple 的代轉信箱，以後也可能會換。只能拿來聯絡，不可以拿來認人、找舊帳號或自動合併（第 2 條）。已經登入的人要下次重新登入才會有。"] : []),
  "- `state`、`nonce`、`code_verifier` 每次登入都要新的，只能用一次，綁在按下登入的那個瀏覽器；`state` 一定要帶。",
  "- 授權碼一分鐘內要換、只能換一次；轉回的網址要和登記的一字不差。沒有伺服器的網頁也可以直接叫 `/oauth/token`、`/oauth/userinfo`。",
  `- id_token 要用公鑰（${issuer}/oauth/jwks，RS256）驗章，也要核對 iss＝${issuer}、aud＝${id}、nonce、期限；認人只看 sub。`,
  "- 登入成功就用你自己的登入狀態，之後會員每次打開都不用再問會員中心，也可以不存長期憑證。要存的話：refresh_token 每次用都會換一把新的，要存新的那一把；會員在寰宇登出、停用或刪除帳號，這把就失效。",
  "- 登出用 `/oauth/logout`（帶 `id_token_hint`、`post_logout_redirect_uri`）：只登出你的網站，寰宇的 App 照舊登入著。只清你自己的登入狀態也可以。",
  "- 還沒填本名的會員，`name` 先給他登入帳號（LINE、Google、Apple）上的名稱，填了本名以後下次登入就是本名；兩種都沒有的不會有 `name`，請顯示「寰宇會員」。名字只拿來顯示，不可以拿來認人或當成真名。",
  `- 登入按鈕下面要寫一行小字：「會把你的會員編號、名字、大頭照${email ? "、登入信箱" : ""}給這個網站」。按了就去登入，不要多一個確認步驟。`,
  "",
  "## 一定要守的規則",
  "1. 會員中心連不上、回 429 或 5xx，是「暫時不能用寰宇帳號登入」：請人等一下再試，或用你原本的登入方式。已經登入的人不可以因此被登出。",
  `2. 可以存的只有編號、名字、大頭照${email ? "、登入信箱四" : "三"}樣。授權碼、憑證、鑰匙${email ? "、信箱" : ""}不可以寫進紀錄、網頁或對話。`,
];
const OLD = (id: string, issuer: string, scopes: string[] | null): string[] => [
  "## 舊接法（/v1）照舊可用",
  `已經接好的不用改：${issuer}/v1/auth/*、/v1/me/profile、/v1/me/amway、/v1/eligibility/context、/v1/apps/${id}/*、/oauth/jwks，網址、欄位、錯誤代碼都和以前一樣。新的功能請用上面的接法。`,
  `權限範圍：${list((scopes ?? Object.keys(SCOPES)).map((s) => `${s}（${SCOPES[s] ?? s}）`))}`,
];

/** returns：「只用寰宇帳號登入」的網站登記的轉回網址；email＝可以多拿登入信箱（都另外放在 oauth_clients）。 */
export function handoffText(app: App, issuer: string, returns: readonly string[] = [], email = false): string {
  const old = app.kind !== "login" && (app.scopes_json !== null || !!app.hook_url);
  return [
    `【${app.name} 的串接說明｜版本 ${HANDOFF.version}｜${HANDOFF.updated}】`,
    `最新版永遠在 ${issuer}/handoff/${app.id}（公開，沒有鑰匙）。已經接好的 App 只補差異，不要整份重做。`,
    "",
    "## 登記的資料",
    `- 代號：${app.id}`,
    `- 網址：${app.url ?? "（還沒填）"}`,
    ...(app.callback ? [`- 登入後轉回：${app.callback}`] : []),
    ...(app.returns.length ? [`- 手機 App 轉回：${list(app.returns)}`] : []),
    ...(app.kind === "login" ? [`- 登入後轉回：${returns.join("、") || "（還沒填，要先請杜杜龍登記）"}`] : [`- 可以查的欄位：${list(app.fields)}`]),
    ...(app.hook_url ? [`- 通知送到：${app.hook_url}`] : []),
    "",
    ...(app.kind === "inside" ? INSIDE(app.id) : app.kind === "outside" ? OUTSIDE(app.id, issuer) : LOGIN(app.id, issuer, email)),
    "",
    ...(old ? [...OLD(app.id, issuer, app.scopes_json ? (JSON.parse(app.scopes_json) as string[]) : null), ""] : []),
    ...(app.kind === "login" ? [] : [...RULES, ""]),
    ...ACCOUNTS,
    ...MERGED(app.kind === "login", [...TOLD, ...(app.hook_url ? ["- 用舊接法收通知的：`member.merged` 帶著 `dropped`（被併掉的）和 `kept`（留下來的）。"] : [])]),
  ].join("\n");
}

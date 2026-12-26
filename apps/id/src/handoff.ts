/**
 * 串接說明：給開發另一款 App 的人（多半是另一個 AI）看，照著做就能接上會員中心。
 * 內容由「App 登記」自動產生，網址公開，裡面沒有任何鑰匙。做法有改，版本就要跟著加（tests/handoff.test.ts 會擋）。
 */
import type { App } from "./apps.ts";
import { SCOPES } from "./registry.ts";

export const HANDOFF = { version: "2026-12-27.2", updated: "2026-12-27（台灣時間）" };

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
const LOGIN = (id: string, issuer: string): string[] => [
  "## 怎麼接（只用寰宇帳號登入）",
  "標準的 OpenID Connect：授權碼＋PKCE（S256）。",
  `- 設定網址：${issuer}/.well-known/openid-configuration`,
  `- client_id：${id}；不一定要有 client_secret：杜杜龍沒有在後台產生過，就用 none（靠 PKCE），產生過才要帶（網頁或手機程式不要放）`,
  "- scope：`openid profile`。只會拿到固定編號（sub）、名字（name）、大頭照（picture）；中心、獎銜、電話、信箱都不會給。",
  "- `state`、`nonce`、`code_verifier` 每次登入都要新的，只能用一次，綁在按下登入的那個瀏覽器；`state` 一定要帶。",
  "- 授權碼一分鐘內要換、只能換一次；轉回的網址要和登記的一字不差。沒有伺服器的網頁也可以直接叫 `/oauth/token`、`/oauth/userinfo`。",
  `- id_token 要用公鑰（${issuer}/oauth/jwks，RS256）驗章，也要核對 iss＝${issuer}、aud＝${id}、nonce、期限；認人只看 sub。`,
  "- 登入成功就用你自己的登入狀態，之後會員每次打開都不用再問會員中心，也可以不存長期憑證。要存的話：refresh_token 每次用都會換一把新的，要存新的那一把；會員在寰宇登出、停用或刪除帳號，這把就失效。",
  "- 登出用 `/oauth/logout`（帶 `id_token_hint`、`post_logout_redirect_uri`）：只登出你的網站，寰宇的 App 照舊登入著。只清你自己的登入狀態也可以。",
  "- 還沒填本名的會員不會有 `name`，請顯示「寰宇會員」，不要拿別的名字代替。",
  "- 登入按鈕下面要寫一行小字：「會把你的會員編號、名字、大頭照給這個網站」。按了就去登入，不要多一個確認步驟。",
  "",
  "## 一定要守的規則",
  "1. 會員中心連不上、回 429 或 5xx，是「暫時不能用寰宇帳號登入」：請人等一下再試，或用你原本的登入方式。已經登入的人不可以因此被登出。",
  "2. 不可以用名字、信箱自動合併帳號。原本就有你那邊帳號的人，要先用原本的方式登入，再自己按「連結寰宇帳號」。",
  "3. 一個寰宇編號只能連到一個帳號；已經連到別人的，要拒絕並說清楚，不可以改連過去。",
  "4. 可以存的只有編號、名字、大頭照三樣。授權碼、憑證、鑰匙不可以寫進紀錄、網頁或對話。",
];
const OLD = (id: string, issuer: string, scopes: string[] | null): string[] => [
  "## 舊接法（/v1）照舊可用",
  `已經接好的不用改：${issuer}/v1/auth/*、/v1/me/profile、/v1/me/amway、/v1/eligibility/context、/v1/apps/${id}/*、/oauth/jwks，網址、欄位、錯誤代碼都和以前一樣。新的功能請用上面的接法。`,
  `權限範圍：${list((scopes ?? Object.keys(SCOPES)).map((s) => `${s}（${SCOPES[s] ?? s}）`))}`,
];

/** returns：「只用寰宇帳號登入」的網站登記的轉回網址（另外放在 oauth_clients）。 */
export function handoffText(app: App, issuer: string, returns: readonly string[] = []): string {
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
    ...(app.kind === "inside" ? INSIDE(app.id) : app.kind === "outside" ? OUTSIDE(app.id, issuer) : LOGIN(app.id, issuer)),
    "",
    ...(old ? [...OLD(app.id, issuer, app.scopes_json ? (JSON.parse(app.scopes_json) as string[]) : null), ""] : []),
    ...(app.kind === "login" ? [] : RULES),
    "",
  ].join("\n");
}

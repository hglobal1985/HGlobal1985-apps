# 會員中心（`apps/id`）

兩支 Worker、兩個資料庫：

| 程式 | 做什麼 | 資料庫 |
|---|---|---|
| `hglobal-roster`（`src/roster/`，設定檔 `wrangler.roster.jsonc`） | 名冊窗口：每款 App 用內部連線問「這個人是誰」。只查不改、沒有公開網址 | 只接名冊 |
| `hglobal-id`（`src/index.ts`，設定檔 `wrangler.jsonc`） | 登入的大門、改會員資料、舊接法 `/v1`、排程 | 名冊＋保險箱 |

- **名冊** `hg-roster`（`migrations-roster/`）：大家看得到的。**保險箱** `hg-vault`（`migrations-vault/`）：登入方式、登入鑰匙、電話、生日、信箱。
- 兩個資料庫一起改：先寫保險箱（同一批放一張待辦），再寫名冊；中間斷掉，排程一分鐘內接著做完（`src/lib/db.ts` 的 `both`）。
- 新增資料表：建表檔和 `src/tables.ts` 一起改（合併、刪帳號、備份怎麼辦），漏了測試不過。

```bash
npm test -w @hg/id            # 測試
npm run dev -w @hg/id         # 本機 http://localhost:8810，假的 LINE／Google／Apple 登入頁、示範會員
npm run deploy -w @hg/id      # 部署（安全檢查和其他 App 同一套）
```

---

# 給寫畫面的人：可以叫會員中心做什麼

前台打 `/api/v3/id/<路徑>`，行動大學的伺服器原樣轉過來；伺服器自己要叫就用 `c.id.call("<路徑>", 內容, 登入串)`。
一律 `POST`、JSON 進、JSON 出（上傳圖片例外，會寫明）。
錯誤是 `{ error: { code, message } }`，**`message` 可以直接給會員看**。

| 狀態 | 意思 | 畫面怎麼做 |
|---|---|---|
| 400、409、422 | 填的東西不對、現在不能這樣做 | 顯示 `message` |
| 401 `signed_out` | 真的登出了 | 回到沒登入的樣子 |
| 403 | 沒有權限 | 顯示 `message` |
| 409 `unfinished` | 已經收到，正在處理 | 顯示 `message`，不用再送一次 |
| 429 | 太多次 | 顯示 `message` |
| 503 | 會員中心忙 | 「會員中心忙線中，請稍後再試」。**不可以說成沒登入或沒權限** |

「誰」這一欄：App＝只有 App 的伺服器自己可以叫（從前台網頁轉過來的一律回 404）；我＝登入的人；大家＝沒登入也可以。

## 登入的大門（公開網址，整頁轉過去）

`https://id.hglobal1985.com/go/<line|google|apple|auto>?app=learn&state=<隨機 8～256 字>&back=</原本那一頁>`

| 多的參數 | 什麼時候用 |
|---|---|
| `ret=` | 手機 App：登記過的回傳網址（`hglobal-learn://auth/callback`）。沒寫就用登記的 `callback` |
| `stay=1` | 從 iPhone 主畫面圖示出發：LINE 不要跳到 LINE App，跳出去就回不來了 |
| `link=` | 加一種登入方式（`login/add` 給的網址已經帶好） |
| `to=/…` | 會員中心自己的頁（緊急頁、用寰宇帳號登入別的網站），不用 `app` |

- 走完轉回 `<callback>?…&state=<原本的>&back=<原本的>`，帶下面其中一個：

| 帶回來 | 意思 | App 怎麼做 |
|---|---|---|
| `code=` | 登入好了（60 秒、只能用一次） | `session/redeem` 換成登入，放 Cookie，轉回 `back` |
| `none=1` | `/go/auto`：這個瀏覽器沒有登入過 | 直接回 `back`，不用說什麼；一天內不要再問 |
| `linked=line` | 加好一種登入方式 | 回 `back`，「已加上 LINE 登入」 |
| `error=cancelled` | 他按了取消 | 回 `back`，不用說什麼 |
| `error=claimed` | 他送出「請人幫我接回來」 | 回 `back`，不用說什麼 |
| `error=failed` | 對方那邊出錯 | 「登入沒有成功，請再試一次」 |
| `error=expired` | 等太久 | 「等太久了，請再按一次」 |
| `error=in_use` | 這個帳號已經是別人的登入方式 | 「這個 LINE 帳號已經有別的寰宇帳號在用」 |
| `error=other_browser` | 加登入方式時換了瀏覽器 | 「請在同一個瀏覽器裡加」 |
| `error=off` | 帳號停用 | 「這個帳號停用中，請聯絡你的上手或中心的窗口」 |

- App 產生的 `state` 放在自己的 Cookie，**至少留 1 小時**（第一次來的人會先看到「你以前來過嗎」，可能想很久）。
- 回來時 `state` 對不上（LINE 常把人帶到另一個瀏覽器）：不要顯示錯誤，產生新的 `state` 再轉去 `/go/auto` 一次（自己加一個記號，只重來一次，才不會繞圈）。
- **「在別款 App 登入過」**：讀得到 Cookie `hg_was=1`（網域 `.hglobal1985.com`）才去問一次，沒有就不用問。網頁可以直接 `POST https://id.hglobal1985.com/go/ask`（`credentials: "include"`、JSON `{ state }`）→ `{ code }` 或 `{ code: null }`，不用整頁跳轉；2 秒沒回就算了，留在原頁。
- 在 LINE、Facebook 裡面按 Google，大門自己會顯示「用手機的瀏覽器打開」。
- 登出：App 清掉自己的 Cookie 和 `hg_was`，再叫 `session/end { which: "this" }`。

## 登入、裝置、登入方式

| 路徑 | 誰 | 送 | 回 |
|---|---|---|---|
| `login/open` | 大家 | – | `{ providers: [{ id, name }] }` 哪幾種登入開著 |
| `session/redeem` | App | `{ code, state, device?, platform? }`，或主畫面通行證 `{ pass, device?, platform? }` | `NewSession { sid, token, answer }`；400 `bad_code`＝用過或過期 |
| `session/upgrade` | App | `{ refreshToken?, accessToken?, ssoToken?, device?, platform? }`：舊版存在瀏覽器裡的憑證，有哪個給哪個 | `NewSession`。**可以重複換，舊的不會作廢**（但在新版按登出，舊憑證會一起失效）；401 `signed_out`＝真的登出了，其他錯誤都要留著舊憑證下次再換 |
| `session/check` | App | 標頭帶登入串 | `{ ok: true, sid, answer, createdAt }` 或 `{ ok: false }` |
| `session/list` | 我 | – | `{ devices: Device[] }`：`{ id, name, platform, apps: [{ id, name }], how, firstAt, lastAt, current }`，同一支手機的好幾款 App 是一筆，自己這台排第一 |
| `session/end` | 我 | `{ which: "this" \| "all" \| 裝置編號 }` | `{ ended: 幾筆 }`。`all`＝連自己這台也登出 |
| `session/close` | App | `{ sids, device? }` | `{ ended }`。登出時會員中心剛好沒回答，App 之後補送（`device: true`＝同一台裝置的其他 App 也一起）；換了一個人登入，原本那一筆不用了 |
| `session/pass` | 我 | `{ for: "install" \| "switch" }` | `{ pass, seconds }`：放在主畫面圖示（一天）或換瀏覽器（十分鐘）的通行證，只能用一次 |
| `login/list` | 我 | – | `{ logins: [{ provider, name, email, linkedAt, lastAt }], open: [{ id, name }] }` |
| `login/add` | 我 | `{ provider }` | `{ url }`：App 補上 `state`、`back` 再整頁轉過去 |
| `login/remove` | 我 | `{ provider }` | `{ logins }`；409 `last_login`＝最後一種不能拿掉 |

`platform`＝`web`、`ios`、`android`；`device`＝給本人看的裝置名稱。

## 寄信

| 路徑 | 誰 | 送 | 回 |
|---|---|---|---|
| `mail/find` | App | `{ members: [會員編號…] }`，一次最多 200 位 | `{ emails: { 會員編號: 信箱 } }`：沒有信箱、停用、刪除的不列。只拿來寄信，不可以存起來、不可以寫進紀錄 |

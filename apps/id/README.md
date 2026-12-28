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
npm run restore -w @hg/id     # 有哪幾份備份；後面加日期＝從那一份還原
```

## 備份與還原（`src/backup/`）

- **每天台灣時間 03:40** 把名冊和保險箱整份備份到檔案桶 `hglobal-id-files` 的 `backup/<日期>/`（舊會員中心每週備份的在 `backups/`，不會再有新的，也不會自動刪）。留 14 天＋8 個星期＋6 個月，過期的自己清掉。做到一半會接著做；失敗三次寄信給超級管理員，一天最多一封。
- 哪一張表要備份寫在 `src/tables.ts`；不備份的都寫了原因（幾分鐘就過期的代碼、只留 30 天的個資舊值…）。
- **刪除名單另外放一份**在 `backup/gone/`，一個人一個小檔，只有編號。還原最後一定照名單再刪一次，刪掉的人不會跑回來。
- 永久清除（刪除帳號的期限到了，或選了立刻永久刪除）滿 21 天，還留著的舊備份也會自動拿掉那個人（最晚 35 天就完全不在了，只剩名字和登入記號）。
- 封存的**舊會員中心資料庫**同一個時間也清掉他（`backup/old.ts`）：靠 `wrangler.jsonc` 的綁定 `OLD_ID`（2026-12-27 綁好）；沒綁的地方（本機、演練）什麼都不做，之前漏的會自己補做。平常不會動到它。
- **每個月**自動拿最新的一份真的放回去一次（放進暫時表、逐筆比對、比完刪掉），沒成功會寄信。
- 行動大學後台「備份與還原」看得到最後一次的時間、筆數和演練結果（`backup/last`）。

還原沒有按鈕，用指令（要有 Cloudflare 帳號權限；沒加 `--ok` 只會說明不會做）：

```bash
npm run restore -w @hg/id                                    # 有哪幾份
npm run restore -w @hg/id -- 2026-12-25 --ok                 # 把不見的補回來；改過的、後來才有的不動
npm run restore -w @hg/id -- 2026-12-25 --all --ok           # 整份換回那一天的樣子
npm run restore -w @hg/id -- 2026-12-25 --all --part org --ok # 只換中心和獎銜（people 會員、settings 後台設定）
```

- 做以前會先把現在的樣子存成 `before-…`，後悔了就用那一份再還原一次。
- 不管哪一種，那之後才來的新會員、新登入的手機都不會動；登出過的手機不會又變成登入；那之後的合併、拆回、刪除、停用、強制登出會照樣再做一次，而且不會再通知大家。
- 停機（`CLOSED=1`）的時候也可以還原，其他排程都不會動。

**資料庫整個不見了**：①在 Cloudflare 建兩個新的 D1，把編號填進 `wrangler.jsonc` 和 `wrangler.roster.jsonc` ②停機部署（`npm run deploy -w @hg/id -- --closed`，會自動建好空的資料表）③到檔案桶看 `backup/` 裡最新的日期，用上面第二行還原 ④正常部署。空的資料庫不會被拿去備份，不用擔心蓋掉好的那一份。

**用 Cloudflare 的 D1 Time Travel 倒回去**（只差幾分鐘的時候最快）：先 `npm run restore -w @hg/id -- --save` 把現在的樣子存成 `before-…`，再把兩個資料庫倒回**同一個時間**，然後用 `before-…` 那一份加 `--since 倒回的時間 --ok` 把那之後的新會員、新登入、登出、停用、合併補回來。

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
| `link=` | 加一種登入方式（`login/add` 給的網址已經帶好）。這個瀏覽器登入的不是那個帳號時，會先問一句「要加到○○的帳號嗎」 |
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
- **「在別款 App 登入過」**：讀得到 Cookie `hg_was=1`（網域 `.hglobal1985.com`）才去問一次，沒有就不用問。網頁可以直接 `POST https://id.hglobal1985.com/go/ask`（`credentials: "include"`、JSON `{ state }`）→ `{ code }` 或 `{ code: null }`，不用整頁跳轉；幾秒沒回就算了，留在原頁。行動大學每個瀏覽器還會多問一次（舊網站登入過的人沒有這個記號）。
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
| `line/find` | App | `{ members: [會員編號…] }`，一次最多 90 位 | `{ ids: { 會員編號: [LINE 編號…] } }`：用 LINE 登入的才有。只拿來自動綁定官方 LINE |
| `mail/find` | App | `{ members: [會員編號…] }`，一次最多 200 位 | `{ emails: { 會員編號: 信箱 } }`：沒有信箱、停用、刪除的不列。只拿來寄信，不可以存起來、不可以寫進紀錄 |

## 會員自己的資料

會改東西的都回 `Saved`＝`{ batch, members, profile, undo? }`：`batch` 拿去 `me/undo` 可以復原（十分鐘內），`members`＝這次有誰的名片變了，`profile`＝改完的整份資料，`undo`＝`{ id, label }` 畫面直接交給「復原」那一列（`undoBar(r.undo)`）。全部回答的型別在 `packages/shared/src/id-api.ts`，兩邊共用同一份。

| 路徑 | 誰 | 送 | 回 |
|---|---|---|---|
| `me/profile` | 我 | – | `{ profile }`：名字、頭像、身分、`waiting`（等審核的）、`missing`（還沒填的必填）、編號、配偶、每一欄的值和公開或隱藏、九宮格與星座 |
| `me/setup` | 我 | `{ identity, fields, numbers?, numberUnknown?, couple?, notice? }`：第一次填資料，`notice`＝看過的個資說明版本 | `Saved`；422 `missing`（`details.fields` 缺哪幾欄） |
| `me/save` | 我 | `{ fields?, shown?, identity?, short?, indexable? }`，只送有改的 | `Saved`；409 `maybe_couple`、409 `same_name`（`details.choices` 請他選）、409 `not_my_team`（這位上手說過「不是我的團隊」，請他換人）、422 `invalid_field`（`details.field`） |
| `me/shown` | 我 | `{ shown: { 欄位: true \| false } }` | `Saved` |
| `me/numbers` | 我 | `{ numbers: ["123" \| { country, number }], unknown?, couple? }` | `Saved`；409 `maybe_couple`＝別人也填了這個編號，問「你們是夫妻嗎？」，是就帶 `couple: true` 再送一次，不是就帶 `couple: false`（會記進後台「重複的會員編號」）；409 `number_taken`；429 `number_edit_limit`（一天三次） |
| `me/couple` | 我 | `{ end: true }`，或 `{ mode?, first?, label?, one? }`：`mode`＝`shared` 共用獎銜、`separate` 各自維持；`one`＝誰的對外編號是 -1（單方改就生效，另一位自動變 -2；還沒分開的 409 `one_code`） | `Saved` |
| `me/avatar` | 我 | 圖片本體（jpeg、png、webp，2 MB 以內），或 `{ use: "login" \| "none" }` | `Saved` |
| `me/badge` | 我 | `{ set }` 獎章樣式，空的＝用預設。只改變他自己看到的 | `Saved` |
| `badges/sets` | 我 | – | `{ sets: [{ id, name, main, badges: { 獎銜代碼: Badge } }] }`：每一套獎章長什麼樣子 |
| `me/undo` | 我 | `{ batch }` | `{ back, kept, members, profile }`：`kept`＝之後又改過、所以沒退的 |
| `me/not-mine` | 我 | `{ member }`：他填我當上手，但不是我的團隊 | `{ batch, members }` |
| `me/motto` | 我 | `{ now }` 目前這一句 | `{ motto }` 換一句 |
| `me/apps` | 我 | – | `{ apps }`：用過哪幾款、最後一次什麼時候 |
| `me/notice` | 我 | `{ ver }` 看過的個資說明版本 | `{ ok: true }` |
| `me/export` | 我 | – | `{ name, html }`：下載我的資料，一般人打得開的網頁檔 |
| `me/links` | 我 | – | `{ links, platforms, max }` 社群連結 |
| `me/links/save` | 我 | `{ links: [{ id?, platform?, url, label? }] }` 整份照這個順序 | `{ batch, members, links }` |
| `me/links/icon` | 我 | 網址 `?id=`，圖片本體；空的＝拿掉 | `{ batch, members, links }` |
| `me/cards` | 我 | – | `{ cards }` 我發的邀請卡 |
| `me/cards/make` | 我 | `{ name, identity, center, rank, note, uses, days }` 先幫他填好的 | `{ card, cards }` |
| `me/cards/end` | 我 | `{ id }` | `{ cards }` |
| `me/invitees` | 我 | – | `{ list: [{ id, name, avatar, at, done }], total, done }`：用我的邀請註冊的人，每一位的 `done`＝第一次的資料什麼時候填好，最外面的 `done`＝幾位填好了 |
| `me/invited` | 我 | `{ code? }` 或 `{ card? }`：從誰的邀請進來的 | `{ by, fill: { identity?, fields } }` 可以先幫他帶好的 |
| `me/leave` | 我 | – | `{ days }` 刪除以後幾天內回來可以全部恢復；-1＝不限天數；0＝只能立刻永久刪除 |
| `me/delete` | 我 | `{ ok: "ok", now? }` 刪除自己的帳號，馬上生效；`now: true`＝立刻永久刪除，不留期限 | `{ members, until }`，`until`＝什麼時候永久清除（9999 年＝不限天數；null＝已經清除）；409 `last_super_admin` |

## 名片、邀請頁、打字提示

| 路徑 | 誰 | 送 | 回 |
|---|---|---|---|
| `card/page` | 大家 | `{ id }` | `{ fields, country, couple, life, indexable, links }`：只有他公開的欄位，沒有會員編號；名字、頭像、獎銜、中心從名冊窗口拿 |
| `card/invite` | 大家 | `{ code? }` 或 `{ card? }` | `{ by: { name, avatar, code }, name, ended }` 邀請頁上寫的 |
| `fields/list` | 大家 | – | 欄位有哪些、分組、順序、說明、選項（`formView`） |
| `terms/suggest` | 我 | `{ pool, text }` | `{ list }` 詞庫提示 |
| `people/suggest` | 我 | `{ text, kind, limit }`：`kind`＝`any`、`platinum`、`diamond`、`meeting`… | `{ list: [{ id, name, sub, avatar, registered, close? }] }`：`close`＝「你是指他嗎」 |

## 審核

| 路徑 | 誰 | 送 | 回 |
|---|---|---|---|
| `review/list` | 我 | – | `{ list: Review[] }`：總部看全部，審核員和會長只看自己中心的；`hints`＝名冊有沒有這個人、編號對不對得上、誰邀請、上手是誰 |
| `review/count` | 我 | – | `{ waiting }` |
| `review/decide` | 我 | `{ ids, ok, why? }` 一次可以好幾件 | `{ batch, members, done, skipped }`：`skipped`＝剛好被別人按過的 |
| `review/history` | 我 | `{ before?, member? }` | `{ list, next }` 誰在什麼時候按的；看更早的，拿 `next` 當 `before` |
| `review/legacy` | 我 | `{ after }` | `{ list, next, total }`：搬家前從來沒有人按過的（只有總部） |
| `review/legacy/decide` | 我 | `{ members, ok }` | `{ batch, members }` |

## 後台「人」

權限由會員中心判斷：`people/list`、`people/one` 是有職務的人看自己範圍，其他是總部（超級管理員、總部秘書），合併、接回、登入方式只有超級管理員。

| 路徑 | 誰 | 送 | 回 |
|---|---|---|---|
| `people/list` | 我 | `{ text?, units?, kinds?, identities?, systems?, roles?, minLevel?, maxLevel?, lack?, state?, book?, waiting?, coupled?, founder?, legacy?, after?, limit? }`；`book: true`＝只看人名簿 | `{ list: ListRow[], next, total }`：一次最多 500 位，`next` 拿去當 `after`；總數只有第一頁給 |
| `people/one` | 我 | `{ id }` | `{ profile, nick, apps, logins, off, invitedBy }`：沒有電話、生日、信箱 |
| `people/private` | 我（總部） | `{ id, why? }` | `{ phone, birthday, email, logins }`：看一次留一筆紀錄 |
| `people/devices` | 我（超級管理員） | `{ id }` | `{ devices }` |
| `people/save` | 我（總部） | `{ id, fields?, shown?, identity?, numbers?, numberUnknown?, couple?, short?, indexable? }`：直接生效、不用審，會員收到通知 | `{ batch, members, ...people/one }` |
| `people/bulk/pick` | 我 | `{ from?, where }`：`where` 和 `people/list` 送的一樣（`from: "assist"` 時和 `assist/list` 一樣） | `{ ids }`：符合篩選的全部編號，不是只有畫面上看得到的；超過 500 位回 422 `too_many`；不是總部也不是協助窗口回 403 |
| `people/bulk/plan` | 我 | `{ ids, set: { identity?, fields } }`：先看會變成怎樣，不會寫進去。能改哪幾欄看 `packages/shared/src/bulk.ts`；總部以外的協助窗口只能改自己負責的人、可以代改的欄位 | `{ batch, total, ids, fields, skip, part, also }`：`ids`＝真的會改的；`skip`＝哪幾位不會改和原因；`part`＝其中一欄放不上去的；`also`＝會跟著一起變的 |
| `people/bulk/save` | 我 | `{ batch, ids, set }`：一段最多 40 位，一段一段送，全部用同一個 `batch`。直接生效、**不發通知**。同一段重送不會改第二次；中途斷了接著送就好 | `{ batch, done, skip, members }`；409 `undone`（這一批已經復原） |
| `people/avatar` | 我（總部） | 網址 `?id=` 加圖片本體，或 `{ id, use: "login" \| "none" }` | 同上 |
| `people/off` | 我（總部） | `{ id, why? }` 停用：馬上全部登出 | `{ members }`；409 `self` |
| `people/on` | 我（總部） | `{ id }` | `{ members }` |
| `people/signout` | 我（總部） | `{ id }` 強制登出 | `{ members }` |
| `people/delete` | 我（總部） | `{ id, ok: "ok" }` 刪除；他回來會恢復（有設天數的在期限內），職務除外 | `{ members, until }` |
| `people/leaving` | 我（總部） | – | `{ list }` 刪除了、還沒永久清除的人（名字、什麼時候清除、是不是自己刪的） |
| `people/purge` | 我（總部） | `{ id, ok: "ok" }` 不等期限，馬上永久清除（刪除以前是超級管理員的，只有超級管理員可以） | `{ list }`；409 `not_waiting` |
| `people/unlink` | 我（超級管理員） | `{ id, provider }` 拿掉一種登入方式 | `people/one` |
| `couples/list` | 我（總部） | `{ recent?, text? }`：`recent`＝最近 30 天 | `{ list: Couple[] }` |
| `couples/bind` | 我（總部） | `{ a, b, first?, mode?, label? }`，`a`、`b`＝編號，名冊上還沒有的人給 `{ name }`（順便加進人名簿） | `{ batch, members }`；409 `same_name`＝不只一位這樣叫 |
| `couples/end` | 我（總部） | `{ id }` 其中一位 | `{ batch, members }` |
| `couples/set` | 我（總部） | `{ id, mode?, first?, label?, one? }` | `{ batch, members }` |
| `merge/plan` | 我（超級管理員） | `{ a, b, keep? }` | `{ kept, dropped, blocked, fields: [{ key, label, kept, dropped, pick, locked? }], notes }`：先看清楚，還沒合併 |
| `merge/do` | 我（超級管理員） | `{ kept, dropped, picks: { 欄位: "kept" \| "dropped" }, ok: "ok" }` | `{ merge, members }`；409 `cannot_merge` |
| `merge/list` | 我（超級管理員） | – | `{ list }` 最近 30 天的，`canUndo`＝七天內 |
| `merge/undo` | 我（超級管理員） | `{ id }` 拆回 | `{ members }` |
| `dups/list` | 我（超級管理員） | – | `{ list: [{ a, b, why, at }] }` 像同一個人的 |
| `dups/different` | 我（超級管理員） | `{ a, b }` 不是同一個人，以後不再列 | `{ batch, members }` |
| `claims/list` | 我（超級管理員） | – | `{ list }` 「請人幫我接回來」：`guess`＝名字一樣的會員，`opened`＝他已經開了新帳號（改用合併） |
| `claims/decide` | 我（超級管理員） | `{ id, member }`，`member: null`＝不接 | `{ ok: true }` |
| `today/count` | 我 | – | `{ reviews }` 幾件等我審核；總部多給 `since`（等最久的那件）、`claims`、`dups`、`names`、`legacy`、`rolesMissing`、`loose`、`hooksFailed` |
| `today/waiting` | App | – | `{ list: [{ kind: "review" \| "claim", id, at, to: [會員編號…] }] }`：全部還沒處理的事和該由誰處理，早上提醒用 |
| `today/undecided` | App | – | `{ dups: [{ k, label }], names: [{ k, label }] }`：還沒決定的每一件，主動提醒看有沒有新的 |
| `today/errors` | App | – | `{ list: [{ k, label }] }`：錯誤週報。每星期固定那一天整理前七天，一款 App 一行，放三天；沒有錯誤就是空的 |
| `today/overview` | 我（總部） | – | `{ members, kinds, days, providers, logins, centers, apps }` 會員總覽，只有數字；`days` 是最近 14 天 |
| `changes/list` | 我（總部） | `{ by?, text?, member?, what?, app?, before?, limit? }`，`by`：`people` 人做的（預設）、`system` 系統自己做的、`all` | `{ list: [{ batch, label, at, by, members, people, app, steps: [{ field, from, to, who? }], more, undone, canUndo }], next, what }`；批次修改一次一筆，`who`＝這一項是誰的；帶 `member` 就只列他自己的 |
| `changes/undo` | 我（總部） | `{ batch, member? }`；`member`＝批次修改時只退這一位的 | `{ what, back, kept, members }` 退回幾筆、後來又改過而留著幾筆。原本只有超級管理員能做的，復原也只有超級管理員可以（清單的 `canUndo` 已經算好）；開關 App 的復原一樣要先確認是本人 |

## 後台「組織、職務、獎銜」

| 路徑 | 誰 | 送什麼 | 回什麼 |
|---|---|---|---|
| `units/list` | 我（總部） | – | `{ units, loose }`；`loose`＝有人填、但不在清單上的系統和中心 |
| `units/save` | 我（總部） | `{ id?, kind, name, names?, parent?, active?, hglobal? }`，`names`＝其他寫法 | `{ batch, members, id }` |
| `units/order` | 我（總部） | `{ ids }` | `{ batch, members }` |
| `units/merge` | 我（超級管理員） | `{ from, to, ok: "ok" }` | `{ batch, members }` 會員、職務一起過去 |
| `units/adopt` | 我（總部） | `{ kind, text, to }` 這個寫法其實是清單上的哪一個 | `{ batch, members }` |
| `roles/list` | 我（總部、會長、總編輯） | – | `{ list, missing, can, units, chiefMax }`；`missing`＝幾個職務沒寫中心；`can`＝他能指派的職務；`units`＝只能管這幾個中心（`null`＝全部）。會長、總編輯只列自己中心的 |
| `roles/set` | 我（總部、會長、總編輯） | `{ member, role, unit?, on }`（總部兩種只有超級管理員；會長只能給自己中心的人；總編輯不能給總編輯和會長） | `{ batch, members }`；總編輯滿了回 `chief_full` |
| `ranks/list` | 我（總部） | – | `{ ranks: [{ code, name, short, level, active, members, badges }], sets }` |
| `ranks/save` | 我（超級管理員） | `{ code, name, level, active, create? }` | `{ batch, members }` |
| `badges/put` | 我（超級管理員） | 圖檔本身（PNG，4 MB 內），網址帶 `?set=&rank=&art=左,上,右,下&full=左,上,右,下&plate=` | `{ batch, members }` |
| `badges/borrow` | 我（超級管理員） | `{ set, rank, of }` 用另一個獎銜的圖 | `{ batch, members }` |
| `badges/drop` | 我（超級管理員） | `{ set, rank }` | `{ batch, members }` |
| `badges/set` | 我（超級管理員） | `{ id, name, pos?, display?, main? }`，`main`＝預設樣式 | `{ batch, members }` |

## 協助會員、協助窗口

| 路徑 | 誰 | 送什麼 | 回什麼 |
|---|---|---|---|
| `assist/me` | 我 | – | `{ all, scopes, fields, groups }`；不是窗口回 403；`fields`＝可以代改哪幾欄 |
| `assist/list` | 我 | `{ after?, limit?, text?, units?, kinds?, minLevel?, maxLevel?, lack? }` | 和 `people/list` 一樣，只有我負責的 |
| `assist/one` | 我 | `{ id }` | 和 `people/one` 一樣，`profile.fields` 只有可以代改的那幾欄；沒有編號、登入方式 |
| `assist/save` | 我 | `{ id, fields, identity? }` 直接生效，會員收到通知 | 同 `assist/one`，多 `batch` |
| `assist/groups` | 我（超級管理員） | `{ kind }`：`platinum` `diamond` `meeting` | `{ groups: [{ key, label, members, writings }] }` |
| `assist/merge` | 我（超級管理員） | `{ kind, from, to }` 兩組算同一組 | `{ groups, batch }` |
| `assist/split` | 我（超級管理員） | `{ kind, key }` 拆出一種寫法，或整組 | `{ groups, batch }` |
| `helpers/list` | 我（超級管理員） | – | `{ list: [{ id, name, avatar, center, scopes }] }`；`auto`＝審核員自動負責自己中心 |
| `helpers/set` | 我（超級管理員） | `{ member, scopes: [{ scope, target, label? }] }` 整份取代，空的＝不再負責 | `{ batch, members }` |

## 後台「人名簿、詞庫、欄位、設定」

| 路徑 | 誰 | 送什麼 | 回什麼 |
|---|---|---|---|
| `book/save` | 我（總部） | `{ id?, name?, aliases?, fields?, identity? }` | `{ batch, members, id }` |
| `book/import` | 我（總部） | `{ rows }` 一次 100 列：name、aliases、legal_name、titles、rank、system、center、platinum、diamond、meeting、since、non_amway | `{ results: [{ row, name, result, why? }] }`，`result`：added、changed、same、skipped、failed |
| `book/drop` | 我（超級管理員） | `{ id, ok: "ok" }` | `{ members }` |
| `names/list` | 我（超級管理員） | – | `{ list: [{ norm, text, n, kinds, by, suggest, reason, options }], total }` 「這是哪一位」 |
| `names/decide` | 我（超級管理員） | `{ list: [{ norm, to }] }`，`to`：會員編號、`null` 照原來的字、`"new"` 新增到人名簿 | `{ batch, members, done }` |
| `names/match` | App | `{ names, members? }` 一次最多 500 個；`members: true`＝只比對已經註冊的會員 | `{ list: [{ name, id, registered, coupled }] }`：`id`＝寫法一樣而且只有一位才有；找不到的不列 |
| `names/open` | App | `{ limit? }` | `{ list }` 給 AI 寫建議用 |
| `names/suggest` | App | `{ list: [{ norm, id, reason }] }` | `{ ok: true }` |
| `terms/list` | 我（總部） | `{ pool }` | `{ pools, list: [{ term, uses }] }` |
| `terms/save` | 我（總部） | `{ pool, from?, to }` 新增、改名、合併 | `{ batch, members }` 已經填的人一起改 |
| `terms/drop` | 我（總部） | `{ pool, terms }` 只從提示拿掉，已經填的不動 | `{ batch, members }` |
| `terms/order` | 我（總部） | `{ pool, terms }` | `{ batch, members }` |
| `fields/all` | 我（總部） | – | `{ blocks, fields, types }` 每一欄的名稱、說明、順序、預設公不公開 |
| `fields/save` | 我（超級管理員） | `{ key?, label, type?, help?, options?, maxLen?, active?, shown? }` | `{ batch, members, key }` |
| `fields/order` | 我（總部） | `{ group, keys }`，`keys: null`＝回到原本的順序 | `{ batch, members }` |
| `platforms/list` | 我（總部） | – | `{ list }` 社群平台 |
| `platforms/save` | 我（總部） | `{ key?, name, active? }` | `{ batch, members, key }` |
| `platforms/icon` | 我（總部） | 圖檔本身，網址帶 `?key=` | `{ batch, members }` |
| `platforms/order` | 我（總部） | `{ keys }` | `{ batch, members }` |
| `platforms/drop` | 我（總部） | `{ key }` | `{ batch, members }` |
| `settings/list` | 我（總部） | – | `{ consumer_review, name_rules, keep_days, chief_max }` 會員消費者要不要先審核、特殊關聯詞、刪除帳號以後幾天內可以恢復（0～180，預設 90）、每個中心最多幾位總編輯（預設 2） |
| `settings/save` | 我（超級管理員） | `{ key, value }` | `{ batch, members, settings, released }`，`released`＝放行了幾位 |

## 後台「系統」

`apps/state`、`apps/drop`、`apps/key`、`apps/stop`、`keys/drop` 要先用指紋或臉部確認是本人（十分鐘內有效）。還沒確認會回 403 `confirm_first`：叫 `keys/start` 拿網址，整頁轉過去，做完會回到 `back`（多帶 `confirmed=1`），再做一次剛才的動作。

| 路徑 | 誰 | 送什麼 | 回什麼 |
|---|---|---|---|
| `apps/list` | 我（超級管理員） | – | `{ apps, choices, scopes, purposes }`；`choices`＝可以給 App 查的資料 |
| `apps/save` | 我（超級管理員） | `{ id, name, url, kind, create?, … }`；新的只要這四樣 | `{ batch, id }` |
| `apps/order` | 我（超級管理員） | `{ ids }` | `{ batch }` |
| `apps/state` | 我（超級管理員） | `{ id, state, why? }`：`on`、`paused` 暫停登入、`off` 整款停用 | `{ batch }` |
| `apps/drop` | 我（超級管理員） | `{ id, ok: "ok" }` 沒有會員用過的才可以 | `{ ok: true }` |
| `apps/key` | 我（超級管理員） | `{ id, what? }`，`what: "hook"`＝通知的簽章鑰匙 | `{ key, name }` 只有這一次看得到 |
| `apps/stop` | 我（超級管理員） | `{ key }` 停掉哪一把 | `{ ok: true }` |
| `apps/check` | 我（超級管理員） | `{ id }` | `{ checks: [{ what, ok, why? }] }` 接好了沒有，`ok: null`＝還看不出來 |
| `apps/errors` | 我（超級管理員） | `{ id }` | `{ total, list: [{ kind, label, page, version, n, day }] }` 這款 App 這七天回報的錯誤，只有次數 |
| `features/list` | 我（超級管理員） | – | `{ list }` 共用功能和哪幾款 App 參加 |
| `features/save` | 我（超級管理員） | `{ key, settings? }` 或 `{ key, app, joined }` | `{ batch }` |
| `keys/start` | 我（超級管理員） | `{ back, add? }`，`add`＝多登記一把 | `{ url }` |
| `keys/list` | 我（超級管理員） | – | `{ list, confirmed }` |
| `keys/drop` | 我（超級管理員） | `{ id }` | `{ ok: true }` |

## 給 App 的伺服器

| 路徑 | 誰 | 送什麼 | 回什麼 |
|---|---|---|---|
| `backup/last` | App | – | `{ last, bad, drill }`：最後一次備份（時間、幾筆、多大）、今天沒做成的原因、最近一次演練 |
| `notices/list` | App | `{ after, limit? }`，`after`＝上次拿到第幾號 | `{ list: [{ seq, member, type, title, body?, link?, group?, at }], next }`。晚十秒才給（剛按了復原的不會出去）；`type: "done"` 沒有對象，意思是同一個 `group` 的都處理好了 |

App 轉送會員按的東西（`forward`）時，回應的標頭 `x-hg-news` 有值就不用等下一分鐘：

| 值 | 意思 | App 做什麼 |
|---|---|---|
| `now` | 名冊多了合併、拆回、刪除、中心合併 | 馬上讀 `roster.events`，把自己存的編號換過去 |
| `soon` | 有新的通知，十秒後才給 | 十二秒後拿 `notices/list` |

名冊事件怎麼跟：照 `seq` 一件一件做，做完一件記一次號碼；重做同一件不可以壞。範例在 `apps/learn/src/domains/members/follow.ts`。

## 對外窗口（別的雲端帳號的 App，`src/outside.ts`）
公開網址 `POST /out/roster/<函式>`、`POST /out/id/<路徑>`，標頭 `x-hg-key` 帶後台發的鑰匙（`hgo_…`）。進出的格式和內部連線一樣，`packages/member-kit` 的 `outside()` 就是接這裡（`tests/outside.test.ts` 真的接一次）。

- 開放的：登入 `login/open`、`session/redeem`、`session/check`、`session/close`；名冊 `viewer`、`cards`、`units`、`ranks`、`events`、`fields { ids, fields }`。其他一律 404。
- 只給用過這款 App 的人；名片只有登記過的欄位有值；電話、生日、信箱一律不給。
- 一天查幾位記在 `service_uses`，超過登記的上限回 429 `day_limit`；登入不受上限影響。
- 鑰匙不對、停用、暫停、超過上限都不可以回 401（App 會當成會員登出了）。

串接說明 `GET /handoff/<代號>`：公開純文字，內容在 `src/handoff.ts`，改了要加版本（`tests/handoff.test.ts` 會擋）。

## 舊的會員網頁網址（`src/pages.ts`）
網頁拿掉了，網址都轉去行動大學對應的頁（302）：`/`、`/my`、`/my/<編號>` → 我的、會員頁；`/my/edit` → 會員資料；`/notifications` → 聊天的通知；`/apps` → 我的 App；`/admin/*` → 管理中心；`/privacy`、`/privacy/amway` → 隱私權頁（內容只有一份，在 `apps/legal`）；`/delete-account` → 帳號設定（刪除帳號在最下面）。`/v1`、`/oauth`、`/badges`、`/icons`、`/avatar`、`/.well-known`、`/handoff`、登入回呼不轉。

## 標準登入（用寰宇帳號登入別的網站，`src/oidc/`）
OpenID Connect：`GET /oauth/authorize` → `POST /oauth/token` → `GET|POST /oauth/userinfo`，登出 `GET /oauth/logout`；說明在 `/.well-known/openid-configuration`，公鑰 `/oauth/jwks`。網站在後台「每一款 App」登記（種類「只用寰宇帳號登入」）。

- 只給固定編號、名字、大頭照；範圍只有 `openid`、`profile`。
- 一定要 PKCE（S256）；轉回網址要一字不差，不對就顯示錯誤頁、不轉；代碼一分鐘、只能用一次，用過的再來就把那次換出來的全部作廢。
- 有發過密碼（client_secret）的網站一定要帶對；沒發過的靠 PKCE。
- 外面的網站登出只登出它自己的。`/logout`、`/oauth/logout` 沒說是哪個網站時先問一次（別人放一個連結不能把會員登出）。
- 測試 `tests/oidc.test.ts`（含每一種騙法）。

## 緊急頁（`src/emergency.ts`，`/emergency`）
行動大學整個打不開時，超級管理員用這一頁停用或恢復帳號、強制登出、設定或拿掉總部職務。登入中的超級管理員就能用，不要求指紋或臉部（和平常的後台一樣）；每個動作都寫進變更紀錄，只收自己網頁送出的表單。網站打不開的通知信裡有這個網址。

## 上線那天要一件一件看的（本機測不到）
1. 用原本登入著的手機打開行動大學、繳作業、點餐：都不用再登入一次。
2. 找一支沒登入過的手機（或無痕視窗），LINE、Google、Apple 各登入一次，三款 App 都試。
3. LINE 裡面打開連結登入；加到主畫面的圖示打開還是登入著。
4. 通行金鑰（指紋、臉部）：在後台改一把 App 的鑰匙，會要求確認。
5. `https://id.hglobal1985.com/v1/health`（好不好）、`/.well-known/openid-configuration`、`/oauth/jwks` 打得開，鑰匙和上線前同一把。
6. 舊網址 `/my`、`/privacy`、`/admin` 會轉到行動大學；`/emergency` 只有超級管理員進得去。
7. 隔天看後台「系統狀態」：每日備份、每天整理都有跑過。

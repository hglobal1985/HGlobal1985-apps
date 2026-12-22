# 請中央會員系統配合：新增 LINE 登入、Apple 登入、登入方式連結與帳號合併（行動大學 2026-12-20）

杜杜龍指示：很多人反映註冊太複雜，Google 登入在 iPhone 上步驟很多、常忘記密碼。請中央會員系統在現有 Google 登入之外，新增 **LINE 登入** 與 **Apple 登入**，並提供「一個會員可以有多種登入方式」與「管理員合併重複帳號」的標準做法。全寰宇 App 生態系（行動大學、繳作業系統、點餐系統…）共用，所以一律做在中央，不要讓各 App 自己接 LINE／Apple。

**最重要：已登入的會員一個都不能被登出**。現有的 Google 登入、共用登入（sso）、通行金鑰、Refresh Token 全部照舊運作，新功能只能「增加」，不可以改既有端點的行為或回應格式（只能加欄位）。

---

## 一、LINE 登入

1. 用 LINE Login（OpenID Connect，scope `openid profile email`）。
2. **LINE 登入頻道要建在和寰宇官方帳號（Messaging API 頻道）同一個 Provider 底下**：這樣同一個人在 LINE 登入拿到的 userId，和官方帳號收到訊息的 userId 是同一個，行動大學的「Line雲端頻道」才能自動認出是誰、不用再輸入綁定碼。
3. 授權畫面帶 `bot_prompt=normal`：讓會員在同一個畫面順便勾「加入寰宇官方帳號好友」。
4. 申請 LINE 的 Email 權限（免費，要在 LINE Developers 後台送審）；會員拒絕給 Email 也要能登入。
5. 要能在 **LINE App 內建瀏覽器**裡直接完成登入（LINE 內建瀏覽器的自動登入），不要像 Google 一樣要求換瀏覽器。
6. 電腦上用 LINE 的行動條碼登入（LINE Login 本身就有）。
7. 新會員第一次用 LINE 登入：暱稱、大頭照自動帶入 LINE 的（會員之後可以改）。

## 二、Apple 登入（Sign in with Apple）

1. 杜杜龍已經有 Apple 開發者帳號。請列出杜杜龍要在 Apple 後台做的設定（Services ID、網域驗證、Sign in with Apple 金鑰 .p8），一步一步、白話寫；金鑰只放在中央伺服器的機密設定。
2. 網頁版與 iPhone App 都要能用（iPhone 上會出現系統的 Face ID 確認）。
3. Apple 只在**第一次**授權時給名字：第一次就要存成暱稱。
4. 會員選「隱藏我的電子郵件」時拿到的是代轉信箱（`@privaterelay.appleid.com`）：可以存，但**不要當成聯絡信箱**，也不要拿來比對同一個人（見第四段）。
5. 要上架 App Store 時，蘋果規定有 Google 登入就必須同時提供 Apple 登入，所以這一項也是上架的前置作業。

## 三、App 端的串接方式（請照這個格式做，行動大學會照這個寫；若要調整請在串接指令裡寫清楚）

沿用現在 Google 的「登入中繼」做法，只是把 `google` 換成登入方式代碼：

1. `GET /v1/auth/providers?app_id=learn` → `{"providers":[{"id":"google","label":"Google"},{"id":"line","label":"LINE"},{"id":"apple","label":"Apple"}]}`
   只列已經開通的方式；App 只顯示有列出的按鈕。
2. 開始登入：`https://id.hglobal1985.com/auth/{provider}/start?app_id=learn&nonce=<nonce 的 SHA-256>&return=<回傳網址>&state=<隨機字串>`，`{provider}` 為 `google`／`line`／`apple`。
   - 網頁版回傳網址照舊（App 已登記的網頁回傳頁）；手機 App 請另外登記 `learn://auth/line`、`learn://auth/apple`（或說明改用哪一個）。
   - 完成後回傳 `?id_token=…&state=…&provider=<代碼>`（失敗：`?error=…&state=…`），格式和 Google 相同。
3. 換 Token：`POST /v1/auth/{provider}`，body 和 Google 一樣 `{"app_id","id_token","nonce","device_label"}`，回應格式也和 Google 一樣（`access_token`、`refresh_token`、`user{member_id,status,is_new}`），**另外多回**：
   - `provider`：這次用的登入方式；
   - `linked`：`true` 表示這次是「自動連結到原本的帳號」（見第四段），App 會顯示一句「已連結到你原本的帳號」。
4. 共用登入（sso）、通行金鑰、登出所有 App：不分登入方式，照舊。

## 四、防止同一個人變成兩個帳號

1. **一個會員可以有多種登入方式**（Google、LINE、Apple 都掛在同一個 member_id 底下）。
2. **自動連結**：用新的登入方式登入時，若登入方式提供的是「已驗證的真實 Email」，而且和某個既有會員的已驗證登入信箱相同 → 直接把這個登入方式加到那個會員，不要另開新帳號（回應 `linked: true`）。Apple 代轉信箱、沒有 Email、Email 未驗證的，都不自動連結。
3. **會員自己連結**（給 App 的「我 › 帳號設定 › 連結登入方式」）：
   - `GET /v1/me/identities` → `{"identities":[{"provider":"google","label":"Google","email":"遮罩後的信箱","linked_at":"…"},{"provider":"line","label":"LINE","subject":"<LINE userId>","linked_at":"…"}],"available":["apple"]}`
     LINE 那一筆一定要給 `subject`（LINE userId），行動大學用它自動綁定 Line雲端頻道。
   - 開始連結：`https://id.hglobal1985.com/auth/{provider}/start?app_id=learn&link=1&…`（帶會員本人的 Access Token 換來的一次性代碼，做法請中央決定並寫進串接指令）；如果那個 LINE／Apple 已經屬於另一個會員，回錯誤 `identity_in_use`，不要偷偷搬過來（那是第五段管理員合併的工作）。
   - 取消連結：`DELETE /v1/me/identities/{provider}`；**只剩一種登入方式時不能取消**（回 `last_identity`）。
4. 會員中心網站的登入頁也請照「上次用哪一種登入」標示（App 端會自己記住，網站端請中央比照）。

## 五、管理員合併重複帳號（給行動大學的後台「會員帳號合併」頁）

杜杜龍要在行動大學後台手動決定要不要合併：名字或暱稱相同／相似的帳號會自動列成建議，按同意才合併；兩個帳號的基本資料有衝突時，一個欄位一個欄位選要留哪一邊。

1. 建議清單：`GET /v1/admin/members/merge-suggestions?app_id=learn` → 每組兩位會員（member_id、本名、暱稱、頭像、登入方式、最後登入時間、相似原因：本名相同／暱稱相同／名字相似／Email 相同）。
   名字相似的判斷請考慮：去掉空白、全半形、繁簡字、同音字（行動大學已有同音比對，若中央沒有，App 可以自己比，中央只要提供「列出全部會員的本名＋暱稱」的端點即可）。
2. 比對資料：`GET /v1/admin/members/merge-preview?keep=<id>&drop=<id>` → 兩邊的會員基本資料、Amway 欄位全部列出，並標出「不一樣」的欄位。
3. 執行合併：`POST /v1/admin/members/merge`，body `{"keep":"<留下的 member_id>","drop":"<要併掉的 member_id>","take":{"<欄位代碼>":"drop", …}}`
   - `take` 列出要改用「被併掉那一邊」內容的欄位，沒列的保留 keep 的；
   - 被併掉帳號的所有登入方式、通行金鑰、夫妻關係、人名簿綁定、獎銜審核紀錄移到 keep；
   - drop 之後不能再登入，所有 App 裡它的登入都失效（會員下次用任何方式登入都會是 keep）；
   - 不能復原，所以請留稽核紀錄（誰、何時、合併了誰、選了哪些欄位）。
4. 通知各 App：送 webhook 事件 **`member.merged`**，內容 `{"kept":"<member_id>","dropped":"<member_id>"}`。各 App 收到後把自己資料庫裡 dropped 的資料（報名紀錄、學習進度、我的最愛、留言、Line雲端頻道檔案…）搬到 kept。若 App 沒有 webhook，請提供 `GET /v1/admin/members/merged?since=` 讓 App 補抓。
5. 權限：只有超級管理員（杜杜龍）能呼叫。

## 六、要請中央回覆行動大學的事

1. 以上端點最後的網址與欄位（如果有改，請寫進 `https://id.hglobal1985.com/handoff/learn` 的新版本，並在「六、已串接 App 的更新檢查清單」加一條）。
2. 杜杜龍要在 LINE Developers、Apple Developer 後台做的設定步驟（白話、一步一步）。
3. 正式開通的時間點：`GET /v1/auth/providers` 列出 line、apple 的那一刻，行動大學的登入按鈕就會自動出現。

行動大學這邊會做的：登入畫面依裝置排順序（iPhone 先 Apple、在 LINE 裡先 LINE、安卓與電腦先 LINE）、記住上次用哪一種、至尊模式只放一顆大按鈕、LINE 登入自動綁定 Line雲端頻道、帳號設定頁的「連結登入方式」、舊會員下次登入問一次要不要加上 LINE／Apple、後台「會員帳號合併」頁。中央完成前這些都不會出現，現有登入不受影響。

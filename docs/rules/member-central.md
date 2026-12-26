# 杜杜龍規則：中央會員串接、登入、審核、職務、通知推播

> 從 CLAUDE.md 原文搬來，內容一字未改（2026-11-22 瘦身）。動到這個領域的功能前請先讀；規則依時間順序，後面的條目常會「取代」前面的。

- **費用與審核（杜杜龍 2026-11-16）**：課程設定的「費用」改名「費用與審核」，面板下方是「審核窗口」（`features/course-edit/review-desk.tsx`，每項立即儲存）：**（2026-12-13 起①審核群組已移除，改由「設定 › 審核人員」，見 registration-access.md「全站取消繳費」）** ① 審核群組（已移除）② 指定身份（主辦中心的會長／音控／小編，`courses.review_roles`）③ 指定會員：產生 24 小時有效、只能一人使用的邀請網址 `/review-invite/代碼`，用系統分享選單傳出（文字範本＝分享預設值的 `reviewerInviteText`），對方登入後按「接受」即加入 `course_reviewers`；清單可刪除。後端審核範圍在 `reviewScope`／`scopeSql`。
- **新增課程（杜杜龍 2026-11-16）**：不預設建立第一堂章節；新增畫面有主講人姓名、獎銜、職稱（中央詞庫，打字自動顯示相關詞）。「系列」只限超級管理員設定（前後端都擋）。課程「基本資料」也可以設定活動日期（與「時間與地點」同一份資料）。
- **報名與營收報表（杜杜龍 2026-11-17；2026-12-13 已移除，改成「報名人數統計」，見 registration-access.md）**：設定 > 報名與營收報表（`app/admin/report.tsx`，`GET /admin/reports/registrations`、`.csv`），範圍同報名審核權限；依中心／課程／月份加總，繳費金額只算已開通的付費報名。
- **手機推播通知（杜杜龍 2026-11-17）**：網頁版 Web Push（`src/push.ts`、`apps/mobile/public/sw.js`、`src/lib/web-push.ts`），設定 > 通知設定的「手機推播」開關，每個裝置各自開啟；每則站內通知（`notify()`）都會自動推播（寫入後背景＋每 10 分鐘排程補推），台灣時間 20:00 後發「明天開課提醒」給已報名學員。金鑰只在 Cloudflare Secret `VAPID_PRIVATE_JWK`。iPhone 需「加入主畫面」後開啟（iOS 16.4+）。App 版推播待上架後再接。新增任何通知一律走 `notify()`，自然就有推播。
- **LINE 等內建瀏覽器的 YouTube 播放（杜杜龍 2026-11-17）**：這類瀏覽器不准程式代按播放，使用者要親手點過一次 YouTube 自己的播放鈕，之後程式才能代按。所以：① **YouTube 影片上的點擊永遠擋掉**（杜杜龍永久指示：不讓使用者點到 YouTube 自己的按鈕與連結，播放暫停只用下方控制列；縮放透明層蓋在影片上；**點一下影片也不會播放／暫停**（杜杜龍 2026-11-17），點兩下仍是還原縮放）。**~~唯一例外~~ **（杜杜龍 2026-11-17 取消例外）：LINE 等 App 內建瀏覽器裡一樣永遠封鎖影片上的點擊，使用者不能按影片裡的播放鈕與任何連結；要播放只能按紅色警示條改用系統瀏覽器開啟**（內建瀏覽器按播放 1.5 秒沒開始會提示改用系統瀏覽器）；② YouTube 的 iframe 在連續播放期間固定不重建，換章節用 `engine.loadYoutube`（loadVideoById）在原 iframe 內切換，iframe 網址只在第一次決定；③ 按播放後 1.5 秒沒開始（僅內建瀏覽器）提示改用系統瀏覽器開啟。不可再讓換章節重建 iframe。④ LINE 裡程式無法代按播放（平台限制），所以全站偵測到「App 內建瀏覽器」時一律顯示紅色警示條（見下一條）。⑤ 縮放手勢層在播放狀態或影片改變時清掉殘留的觸控記錄（`player-layer.web.tsx`）。
- **【2026-12-23 起】LINE 等 App 內建瀏覽器一律顯示「花園大門」引導頁（杜杜龍指定，取代下一條的紅色警示條；使用者說紅色警示像詐騙、不敢按）**：
  - 不論點行動大學哪一個網址，都只看到同一個整頁引導頁，**看不到、也不載入網址後面的內容**；按「走進校園」用手機自己的瀏覽器打開**同一個網址**。`/auth/…` 登入回程例外。
  - **由伺服器直接送一個很小的網頁**（`apps/launch/src/open-guide.ts`：看瀏覽器識別字串，保留標題與分享預覽，拿掉整個 App 的程式，換成 `boot.ts` 打包的 `/open-guide.js`，約 30 KB；`scripts/embed-static.mjs` 打包，超過 120 KB 會停止部署）。App 裡的 `guideOn`（`lib/open-guide.ts`、`app/_layout.tsx` 最外層）只是備援，兩邊的規則要一致；App 清單共用 `packages/server-shared/src/in-app-ua.ts`。
  - **哪些 App 會出現**（杜杜龍 2026-12-23 加後四個）：LINE、Facebook、Messenger、Instagram、微信、TikTok、KakaoTalk、Snapchat、Threads、X、Telegram、WhatsApp。不管從聊天、貼文還是限時動態點，看的是「在哪個 App 裡打開」。各 App 抓分享預覽的程式（Twitterbot、TelegramBot、`WhatsApp/2.x`）不可以比對到，否則分享沒有縮圖（有測試）。Telegram 故意不報名字，靠它放在網頁裡的物件認：網頁開頭小程式 `TELEGRAM_BOOT` 記一個 Cookie `hg_inapp=tg` 並重新整理一次，伺服器之後就直接送引導頁。用手機預設瀏覽器視窗開連結的 App（蘋果的 Safari 視窗、安卓的 Chrome 分頁）本來就是 Safari、Chrome，認不出也不需要引導頁。
  - 畫面（`features/open-guide/`，全部用程式畫、不依賴 React）：標題和 `BrandTitle` 同一套字型、標誌、色階（`ui/brand-title-colors.ts`）；中間拱門慢慢打開，門裡是翻開的書與小樹苗；花草長出來並隨風搖、蝴蝶／花瓣（深色是星空、月亮、螢火蟲）；最下面一排花。深淺色跟著手機。
  - **動畫要慢、要看得完整、舊手機也要順（杜杜龍 2026-12-23 實機錄影：太快、會頓、沒播完）**：① 每一層先畫成點陣圖（`guide.ts` 的 `bake`），**全部畫好才開始播**；② 播放中只准改「移動、縮放、旋轉、透明度」，不可以每一格重畫圖案、重新上色、改 svg 內容；③ 時間在 `style.ts` 的 `T`（開門 3.8 秒、整段約 6 秒、走進門 1.7 秒，有測試把關）；④ 前 2 秒量到每秒不到 22 格，自動收掉花瓣、蝴蝶與搖動（`og-lite`）；手機設定「減少動態效果」直接顯示開好的門。
  - 排版（`layout.ts`，有測試）：由下往上排，花排貼底、按鈕貼著花、花園貼著按鈕，**下方不留白**；多的高度給天空，**標題往下放、放大到接近滿版**（第一眼就看到）。
  - **不放標題、不放任何小字備註（杜杜龍指定）**，只有一顆「走進校園」。唯一例外：按了 2.6 秒還停在原頁（沒跳出去）才出現「沒有自動打開嗎？」＋複製網址。
  - 引導頁出現時不可先讀掉網址上的邀請碼 `?r=`、至尊模式 `?m=XL`（`invite-link.ts`、`mode-link.ts` 先問 `guideOn`），要原樣帶到手機的瀏覽器；清單點擊來源看到 `openExternalBrowser=1` 仍算 LINE。
  - 三種主題（杜杜龍 2026-12-23 改）：**綠櫻桃園**（樹上是綠色的櫻桃，不是紅色）、**紫錐花園**、**白杭菊花海**。架構完全一樣（位置都在 `gardens.ts` 的 `make`），**各自獨立、元素不可混合**（有測試檢查）。**每次打開隨機出現一種、不會跟上一次一樣**（`pickGarden`）。**設定 › LINE 引導頁**（`app/admin/open-guide.tsx`，只能看）可以切換三種主題、淺色深色與看開門動畫。
  - 寰宇繳作業系統仍用舊的紅色警示條（共用元件 `InAppBrowserBanner`）。
- 〔行動大學已改用上一條的引導頁；偵測與開啟方式 `in-app-browser.ts` 仍有效〕**App 內建瀏覽器（杜杜龍 2026-11-17 統一稱呼；對照：手機自己的 Chrome、Safari 叫「系統瀏覽器」）**：LINE、Facebook、Instagram、微信等 App 點連結時開的內建網頁，功能常被限制。偵測與開啟方式只在 `src/lib/in-app-browser.ts`（`APPS` 清單在 `packages/server-shared/src/in-app-ua.ts`，新增 App 只改這裡；iPhone 按鈕寫 Safari、其餘寫 Chrome，因為看不出 Android 使用者的實際預設瀏覽器）。警示條只在 `src/ui/in-app-banner.tsx`：全站所有頁面的最最上方、在返回工具列之上（杜杜龍 2026-11-17 更正，只放在根版面 `app/_layout.tsx` 一處），紅框淡粉紅底、全寬、固定大小、不縮小；標題強制兩行「⚠️目前播放功能被受限⚠️／因為您正在使用x內建瀏覽器」（名稱長於 6 字第二行縮字），按鈕置中「👉按這裡開啟 寰宇行動大學👈」（杜杜龍 2026-11-17 改文字；警示條 zIndex 高於暗化層，永遠不被暗化）。LINE 用網址參數 `openExternalBrowser=1`；Android 其他 App 用 Chrome intent 網址；iPhone 其他 App 試 `x-safari-https` 並複製網址（這兩種尚未實機驗證）。不要在別處另做提示。**改開系統瀏覽器時，主分頁（學習中、通知、設定、全部課程清單）一律改進首頁（杜杜龍 2026-11-17：之前從學習中按會直接開在學習中）；可分享的內容頁（課程、系列、中心）維持原頁面。**警示條下方整個 App 蓋一層 60% 暗化（`DIM_COLOR`，杜杜龍 2026-11-17；只是視覺提醒、`pointerEvents=none` 不擋操作；彈出層與全螢幕提醒在它之上）**。
- **訪客登入提示 `LoginPrompt`（杜杜龍 2026-11-17，全站唯一來源）**：`src/ui/login-prompt.tsx`，「免費註冊登入」鈕＋「解鎖更多功能與學習成就」，同一列置中、只有未登入才顯示，登入後回原頁。放在除了「學習中、通知、設定」以外所有頁面：首頁（取代原「前往登入」）、課程頁、系列頁、中心頁與全部課程各檢視（`CoursesView`）。新增任何公開的深層頁面都要放；要改文字、字級、按鈕只改這個檔案。
- **「尚未登入」提示卡 `GuestGate`（杜杜龍 2026-11-17 永久指示，全站統一用「學習中」那一款）**：`src/ui/guest-gate.tsx`＝圓形圖示＋「尚未登入」＋說明＋綠色「前往登入」鈕。學習中、通知、成就、設定（登入頁，按鈕直接開始 Google 登入）都用它；按鈕文字一律「前往登入」，不可另做「使用 Google 登入」大卡片或別的版面。
- **中心名稱顯示與中央改名自動對應（杜杜龍 2026-11-17）**：① 取消「自動在中心名稱後面補『中心』二字」：`centerTitle`（App）與 `centerShareName`（後端分享預覽）只拿掉尾巴的數字代碼，其餘中央怎麼寫就怎麼顯示（「新竹中心 122」→「新竹中心」、「嘉義生活美學館 166」→「嘉義生活美學館」、「安麗公司」→「安麗公司」）；中心頁自訂名稱（`center_names`）仍優先。② 行動大學的資料用中心名稱正規化當鑰匙（`centerKey`），中央一改名就對不上（2026-11-17 曾因此造成中心分類的課程全部消失）。**`center-reconcile.ts`**：中央清單有變動時（`/centers` 讀到新清單，用簽名記在 `central_snapshots.centers_reconciled`）自動把資料庫所有舊鑰匙換成新的——名稱尾巴的中心代碼（例 122）相同、或去掉「中心」二字後相同就視為同一個中心；涵蓋課程、主辦單位文字、封面、地址、自訂名稱、訂閱、廣播、小編、審核群組、報名紀錄、通知、推播、點閱、短網址、網址別名。新增任何以中心鑰匙存資料的表，要把它加進 `KEY_COLS`。
- **「所有人含訪客」但有獎銜限制的 11 門課維持現狀（杜杜龍 2026-11-17）**：目的是讓訪客也看得到高獎銜才能參加的精彩課程；現有資料不改，規則已改成 B（儲存不會再清掉獎銜）。
- 【2026-12-06 已由 notices.md 取代】**通知頁檢視模式與中央審核（杜杜龍 2026-11-17）**：通知頁最上方四個切換「全部／審核／訂閱／留言」（`app/(tabs)/notices.tsx`；分類由後端 `noticeCategory` 依標題判斷：留言、訂閱＝中心／系列的新課程、章節、教材與廣播公告、審核＝報名審核與結果；其餘只在「全部」）。「審核」裡另外顯示**中央的獎銜、教育中心新申請**（`GET /central-reviews`、`POST /central-reviews/:id/decision`，轉呼叫中央新 API `GET /v1/eligibility/reviews`、`POST …/{id}/decision`，中央 ADR 0030，杜杜龍 2026-11-17 授權修改中央）：用會員本人 Token 即時讀取、**不保存、不寫日誌**；權限與中心範圍**全由中央判斷**（超級管理員與秘書看全部、審核員只看自己已審核中心的；沒有權限或中央沒開放＝`available:false`，整個區塊不顯示）；通過／不通過前先彈出確認面板（`features/notices/central-reviews.tsx`）。中央要在後台「平台設定」替行動大學勾選 `display_name` 才會回名單（否則 403 `field_not_allowed`）。
- **推播通知圖示（杜杜龍 2026-11-18）**：Android 通知左邊的小圖示（`badge`）必須是「透明底的單色白色剪影」才會顯示（用一般彩色圖會變白色方塊）：`public/badge-96.png`（學士帽剪影，由 icon-192 轉出）；右邊大圖是 `icon-192.png`。Chrome 瀏覽器版通知上方的來源文字固定顯示網址（learn.hglobal1985.com），網頁程式無法改；使用者「加入主畫面」安裝成 App 後，來源會顯示 manifest 的名稱「寰宇行動大學」。
- **「加入主畫面」邀請（杜杜龍 2026-11-18 同意）**：安裝成 App 後，手機推播來源才會顯示「寰宇行動大學」。`src/lib/install-app.ts`（接 `beforeinstallprompt`，在 `_layout.tsx` 最早 import）＋`src/ui/install-card.tsx` 的 `InstallCard`：只在手機網頁、未安裝、不是 App 內建瀏覽器時顯示；首頁（可按 ✕ 只關這一次，重新進入首頁或重新開啟網站會再出現，直到安裝為止；杜杜龍 2026-11-18）與設定 › 通知設定（不可關）各放一張；Android 一鍵跳系統安裝視窗，iPhone 顯示「分享 → 加入主畫面」教學。
- **「加入主畫面」卡片樣式（杜杜龍 2026-11-18 改版）**：紅色系（同 App 內建瀏覽器警示條：淡粉紅底、`#B3261E` 紅框紅字紅按鈕），文字固定兩行「安裝至手機主畫面／變成app」，按鈕文字「安裝」，沒有備註小字；右邊 ✕ 與首頁公告跑馬燈的 ✕ 同尺寸（44 觸控、30 圖示）、同粗細、同位置（`install-card.tsx`）。
- **免費課程加上獎銜限制後的存取（杜杜龍 2026-11-18）**：免費課程的「報名」是第一次打開時自動完成的，不算資格；之後課程改成有獎銜限制，不符合的人（即使先前自動報名過）章節鎖住、不能播放（`freeRankBlocked`、`courseDetail` 的 `rankLocked`）。付費課程的報名是繳費換來的，不受影響。**管理者與有該課程編輯權的小編永遠看得到全部內容（編輯模式）**，要驗證學員視角請用沒有任何管理權限的帳號。
- **報名規則（杜杜龍 2026-11-18 永久指示）**：① **所有「課程類」一律手動報名，即使免費**（登入後按「免費報名・有更新會通知你」立即開通）；**不再自動報名**（舊的 `ensureFreeEnrollment` 已刪除，打開課程頁、播放都不會自動報名）；沒報名＝章節鎖住、不能播放（完全公開 `is_public` 課程例外：訪客也能看，登入後仍有報名鈕）。② **報名＝訂閱**：已報名的人在課程有新章節、新教材（`notifyNewContent`→`notifyEnrolled`）或上課日期／地點變更（`updateCourse`）時收到通知（走 `notify()`，自動推播；同系列訂閱者不重複）。③ **「清單、素材類」（`is_list`）永遠沒有報名鈕、也不能報名**（後端 `list_no_enroll`）：點進去就能看清單，每個項目依實際獎銜決定能不能播放／下載（`watchFree`＝只有清單類「符合獎銜」才為 true），沒權限＝鎖頭（提示「獎銜不符，目前無法使用」）。④ 已有的自動報名紀錄保留（等於已訂閱）；只播放過、沒報名的學員，免費課要重新按報名才能看。
- 【2026-12-06 已由 notices.md 第 3 階段取代：逐項 Email 開關移除，改由超級管理員在「通知寄送設定」統一設定】**通知設定頁（杜杜龍 2026-11-18）**：最上方第一個是「手機推播」（開關只管這支裝置；**所有通知都推播，不能逐項關閉**），其次安裝卡片、站內通知、Email 通知。Email 通知下方列出各通知情境（`contract.ts` 的 `NOTICE_KINDS` 9 種，`noticeKindOf(title, link)` 依標題與連結判斷）可逐項開關，**預設只有「付費課程相關的審核通知」會寄 Email**，其餘預設不寄；會員改過的存在 `member_contacts.email_kinds`（migration 0074），寄信時 `email.ts` 的 `recipients` 依情境過濾。新增任何通知標題時，要確認 `noticeKindOf` 會把它分到對的情境。
- **資料完善視窗改上拉選單（杜杜龍 2026-11-18）**：首頁點會員資料彈出的「資料需完整 才可瀏覽課程」（`features/profile-prompt.tsx`）不再是置中彈窗，改用 `BottomSheet`（可下滑收起）；欄位在可捲動區（手機直立時高度夠用，整個一頁顯示不用捲動；橫放小螢幕才需要捲動），「前往會員中心完善更多資料」連結與「儲存／關閉」固定在最下面。
- **管理員身分不可因會員中心暫時查不到而掉級（杜杜龍 2026-11-19 回報）**：`memberContext` 查詢失敗不快取，改用最近一次成功的結果；不可再把「查不到」存成「沒有職務」。
- **完善個人資料選單（杜杜龍 2026-11-19）**：首頁與設定頁最上方的個人名片（`MemberHeader`）點一下都開同一個上拉選單 `ProfilePrompt`，開關邏輯只在 `features/profile-gate.tsx` 的 `useProfileGate`：系統、中心、獎銜有缺時，**每次切換進到首頁或設定頁都自動彈出**（關掉後再切換仍會彈，直到填完）。選單沒有標題；最上方是放大的「前往會員中心完善更多資料」連結；本名欄位標示「本名（購買付費課程時，給中心窗口對帳用途）」。
- **〔已被 2026-12-07「網站正在升級中」取代，文字與畫面以下方新規則為準〕系統暫時無法回應的提示文字（杜杜龍 2026-11-18）**：伺服器沒回正常結果（部署更新中、系統錯誤、回傳不是預期格式）時，全站一律顯示「系統功能正在升級中，請稍後幾分鐘後再試」（`api/client.ts` 的 `UPGRADING_MSG`；後端 500 的訊息同文字）。有明確原因的錯誤（沒有權限、找不到、欄位錯誤…）照常顯示各自的白話訊息；網路不通另有「網路連線不穩定，請稍後再試」。要改這句話只改 `UPGRADING_MSG` 與後端 `handleApi` 的 internal 訊息。
- **（已取消，杜杜龍 2026-12-07 移除「無」勾選：主講人留空就是沒有，見 course-edit.md「基本資料移除三個欄位」）** **課程卡可勾「無」＝沒有主講人（杜杜龍 2026-11-19）**：新增課程卡與基本資料的「主講人、獎銜、職稱」上方有「無」勾選（`BasicsFields` 的 `noSpeaker`，`courses.no_speaker`，migration 0090）：勾了三個欄位隱藏並清空（後端也強制清空），新增時不再要求填主講人。（網址不再用名稱產生，見 center-page.md ⑭。）
- **資料完善視窗可直接勾「我是 Amway 會員」（杜杜龍 2026-11-19）**：`ProfilePrompt` 在 Email 下方有「我是 Amway 會員」勾選，勾了就在原地出現系統、中心、獎銜三欄；按儲存時後端先呼叫中央 `PUT /v1/me/amway/enabled`（`centralEnableAmway`，`PUT /me/central-profile` 帶 `enableAmway: true`），成功才寫三個欄位。**只能開、不能在這裡關**（中央關閉會換掉會員編號），已勾選時顯示為勾選狀態並提示到會員中心取消。取代原本「請先到會員中心勾選」的提示。
- **「主題」不再隱藏分享者等欄位、也不再同步課程資料（杜杜龍 2026-11-19）**：章節編輯勾了「主題」，名稱、分享者、獎銜、職稱四個欄位照常顯示可填；伺服器不再強制把主題章節的內容改成課程基本資料（`speakerSync` 已刪除，課程改主講人也不會動章節）。舊的主題章節保留原本內容。這取代上一條「勾主題的章節仍會套用課程基本資料」。
- **中央獎銜／中心申請有結果時，行動大學自己通知申請人（杜杜龍 2026-11-19 回報申請人沒收到通知）**：中央說的「會員已被通知」只在會員中心，不會到行動大學。所以 `notifyReviewResult`（api.ts）會發站內通知＋手機推播「你的獎銜／中心申請有結果了」，來源兩個：① 審核通過／不通過後，若中央回應帶了申請人（`member_id`）；② 中央 webhook `member.profile_changed` 的欄位清單含 rank／education_center／education_system 時（欄位清單格式未確認，寬鬆讀取，並把欄位名稱記進稽核紀錄 `webhook.profile_changed` 供對照）。2 分鐘內同一人只發一則。**若上線後申請人仍沒收到，查稽核紀錄 `webhook.profile_changed` 的 detail 看中央實際送了哪些欄位，再調整**；必要時請中央的決定回應或事件帶申請人與欄位。
- **獎銜／中心申請的紀錄與通知（杜杜龍 2026-11-19，修正上一條）**：實測中央的 `member.profile_changed` webhook 在核准獎銜時**不會**送（只在註冊時送 `fields: ["contact_email"]`），所以不能靠它。改為行動大學自己留紀錄 `review_log`（migration 0092）：① **申請人**送出資料時，中央回報某欄位「待審核」（`PUT /me/central-profile`）→ 寫一筆紀錄並通知本人「已送出「獎銜」申請，等待審核」（2026-12-06 起取消這則回報給自己的通知，改看「發送紀錄」，見 notices.md）；② **審核者**按通過／不通過（`POST /central-reviews/:id/decision`，前端把該筆申請內容一起帶給後端）→ 依「欄位＋申請內容＋申請人名稱」找到對應的待審紀錄，更新結果並通知申請人「你的獎銜申請已通過／未通過」（找不到申請人也會留審核者的紀錄）；③ 通知頁「審核」分頁在待審清單下面有「已處理的申請」（`GET /central-reviews/history`，審核者看自己處理的、超級管理員看全部），**審核完成後紀錄保留、不會消失**。這些通知標題以「已送出…申請」「你的…申請」開頭，`noticeCategory` 歸在「審核」。紀錄只存欄位名稱、申請的新內容（獎銜代碼或中心名稱）、申請人名稱與結果。**更新前就送出的舊申請沒有紀錄**，不會通知到申請人。
- **審核通知的獎銜用正式中文名稱（杜杜龍 2026-11-20）**：申請紀錄裡獎銜存的是代號（比對用），但通知內容與「已處理的申請」一律轉成中央的獎銜名稱（`rankOptions`），不可顯示代號。**審核者直接替申請人改欄位**目前做不到（中央的管理員修改 API 要網站 session、審核名單沒有 `member_id`，決定 API 不能帶修改值）；需求寫在 `docs/central-request-review-edit.md`，等中央支援後再做「修改後通過」。**刪除帳號後重新註冊仍保留舊的中心狀態是中央那邊的資料行為**（行動大學只清自己的資料），中心已核准過就不會產生新的待審申請，所以不會有「中心審核」可處理。
- 【2026-12-19 已永久移除，見 registration-access.md】**審核時「修改後通過」（杜杜龍 2026-11-20，中央串接指令 2026-11-20.1）**：通知頁審核卡片有「不通過／修改後通過／通過」三顆鈕（系統、中心、獎銜才有「修改後通過」）：獎銜、中心用清單選、系統用輸入，選好後彈確認面板寫明「申請 X → 改成 Y」，再送 `POST /central-reviews/:id/decision`（body 多 `value`，只有 approve 能帶；中央格式同欄位定義：文字或 `{option, custom_text}`，申請值是物件時照物件送）。**中央現在在審核名單每筆帶 `member_id`，處理回應是 `{id, member_id, field_key, decided, modified}`**：行動大學用它直接通知申請人（標題「你的獎銜申請經審核者修改後通過」，內文寫「把 X 修改為 Y」），不必再靠名稱比對（舊方式只當備案）；中央自己也會通知申請人，行動大學不需要通知中央。`member_id` 與審核內容只在審核者本人開啟時即時讀取、**不另外保存**（`review_log` 只記欄位、申請內容、核准內容 `final_text`、結果，migration 0093）；「已處理的申請」會顯示「申請 → 核准（審核者修改）」。中央 422＝內容不合規則、403＝只負責自己中心的審核員不能改成別的中心。取代 `docs/central-request-review-edit.md` 的待辦。
- **向中央讀資料的優化（杜杜龍 2026-11-20 核准，全部照做）**：`apps/launch/src/central.ts`。① **計時**：每次向中央的呼叫都記錄花費毫秒，`handleApi` 把它寫進回應的 `Server-Timing`（瀏覽器 Network → Timing 看 `central0;desc="/v1/…";dur=…`），哪個慢一目了然；記錄只按會員 Token 暫存在記憶體。② **獎銜定義只問一次**：`fieldDefinitions()` 一次取得 `/v1/amway/field-definitions`，`rankOptions`、`rankOptionList`、`rankBadges` 都從它拆（以前各問一次，共 3 次）；快取最長 5 分鐘（串接標準 13），不放寬。③ **先給舊的、背景更新**：`cached(key, ttl, load, staleMs)` 的 `staleMs`＞0 時，過期後 staleMs 內先立刻回舊資料、背景（`setBackground`＝handleApi 每請求設定的 `waitUntil`）去問中央換新；已套用：名稱頭像 `profileDoc`（2 分鐘＋3 分鐘）、`amwayMe`、**職務與中心 `memberContext`（60 秒＋4 分鐘＝權限舊資料最長可用 5 分鐘）**、獎銜資格 `rankEligibility`（10 分鐘＋5 分鐘）；超過上限就站著等。新增任何「要等中央才能回應」的資料，沿用這個做法；**權限相關的舊資料上限不可超過 5 分鐘**。測試 `tests/central-swr.test.ts`。
- **指定邀請制與邀請碼（杜杜龍 2026-11-20，方案一）**：課程設定 › 報名資格條件 › 「報名方式」有「**指定邀請制**」勾選（`courses.invite_only`，migration 0097）。勾選後：① **不看獎銜**（獎銜區反灰並顯示原因；`eligible` 一律為 true、`freeRankBlocked` 略過、報名不檢查獎銜；已設定的獎銜保留，取消勾選就恢復）；② **所有人報名一律人工審核，免費課程也一樣**（`orders.join_method = 'invite_request'`，金額 0 的待審核，審核清單 `reviewList` 納入 `join_method <> ''`，通知審核人員「有新的報名待審核」）；③ 可勾「**設定邀請碼（密碼）**」（`courses.invite_code`，明碼、不分大小寫、可以很簡單）：報名鈕按下去**原地變成輸入邀請碼**（`features/courses/invite-join.tsx`），旁邊「無邀請碼」＝走人工審核、「確定」＝邀請碼正確就**免審核直接開通**（`join_method = 'invite'`，訂單金額 0、`pay_method = 'vip'`〔資料庫限制只能是既有幾種〕，營收報表不灌水），並通知管理員（`reviewerNotices`，標題「有人使用邀請碼加入課程」）與學員本人（「已透過邀請碼加入課程」）。連續輸錯 5 次鎖 10 分鐘（`invite_attempts`、`checkInviteCode`）。先按了「無邀請碼」待審核的人，之後拿到邀請碼可直接加入（會撤掉那筆待審核）。**邀請碼本身不出現在課程資料**（只有 `inviteOnly`、`inviteHasCode`），管理者用 `GET /admin/courses/:id/invite` 讀取；**付費課程的邀請碼只有超級管理員能設定**（`invite_code_super_admin`），免費課程由有編輯權的人設定。測試 `tests/invite-only.test.ts`。
- **全站上方工具列的「＋邀請」（杜杜龍 2026-11-20）**：`features/invite-button.tsx` 的 `HeaderInvite`，放在分享鈕左邊（`PageHeader` 與中心頁各一處）：按下去從下方彈出面板＝QR Code（`qrcode-generator` 在手機上自己產生，`QrCode` 元件）＋網址＋「複製網址」＋「分享」（系統分享圖示）。QR 與網址只是該頁網址，**不帶邀請碼**（邀請碼由管理員另外告知）。學習中、通知、設定等私人頁面不放；新增可分享的頁面，上方工具列也放 `HeaderInvite`（用 `PageHeader` 會自動有）。
- **報名名單＝課程設定第七項（杜杜龍 2026-11-20）**：`features/course-edit/roster-sheet.tsx`（`RosterSheet`）、API `GET /admin/courses/:id/roster?filter=&q=&page=`（每頁 50 筆、每位學員只列最新一筆報名）、`GET …/roster.csv`（全部名單、寫稽核）、`DELETE …/roster/:orderId`（移除資格：取消開通或退回、通知學員「報名資格已被移除」）。**所有課程不論免費付費都有**；**有審核權限的人一律能看、能移除**（超級管理員與有編輯權者看全部；其他審核人員〔審核群組、指定身份、指定會員〕只看自己審核範圍內的報名，`rosterAccess`／`scopeSql`）；課程資料的 `canRoster` 決定非編輯模式要不要顯示入口。欄位：姓名、中心、報名方式（免費／付費／邀請碼／無邀請碼申請）、狀態、日期、**上手白金、上手鑽石**。**上手白金／鑽石是 Amway 資料，不保存**：`central.ts` 的 `lookupUplines`（服務 Token＋`POST /v1/apps/learn/members/lookup`，`fields: ["upline_platinum","upline_diamond"]`、`use: "display"`，**一次最多 100 個**〔超過分批〕，中央限制每分鐘 120 次）只讀「這一頁」，記憶體快取 10 分鐘、不寫資料庫與日誌；失敗、403、422、429、逾時一律回 undefined＝畫面與 CSV 顯示「未提供」且不快取。匯出 CSV 才分批讀完全部。測試 `tests/roster.test.ts`。已移除資格的報名在名單顯示「已退回／移除」。付費且已開通的學員被移除，金額不自動退款（確認面板有提醒）。
- **指定邀請制的課一定要報名才能看（杜杜龍 2026-11-20 回報訪客仍看得到內容）**：勾「指定邀請制」的課程，後端一律當成「要報名的一般課程」：`materialLike` 與 `MATERIAL_LIKE_SQL` 排除 `invite_only`（不是純教材、不能免報名直接看）、`is_public` 由 `deriveIsPublic` 強制為 0（讀取時也再擋一次，`isPublic`／`canWatch`／`lockedAll`），migration 0099 已把既有資料清掉。**沒有權限看內容時，章節區與「其他教材」區都蓋上同一個大鎖頭遮罩**（`app/course/[id].tsx` 的 `styles.mask`，文字「報名後才能觀看」）；新增任何會鎖住內容的區塊，也要蓋同一個遮罩。
- **登入一次永久有效（杜杜龍 2026-11-21 永久指示：只要登入一次就一直有效，除非按登出；並共用中央會員的登入）**：`apps/mobile/src/api/central.ts`。① 網頁版的中央登入憑證（refresh token、access token 與到期時間）存在 **localStorage**（以前是 sessionStorage：關分頁、關瀏覽器、iPhone 主畫面 App 被系統關掉就登出），同一個瀏覽器的所有分頁共用；舊版存在 sessionStorage 的會自動搬過來。② **換發一律跨分頁加鎖**（`withRefreshLock`＝`navigator.locks`）：排到鎖時先看別的分頁是不是已經換好（用它的新憑證），絕不拿舊的 refresh token 去換——兩個分頁拿同一張舊憑證去換，會員中心會判定盜用並整個作廢（這是以前「常常要重新登入」的主因之一）；別的分頁換發或登出時用 `storage` 事件同步。③ **已登入的人不再每開一個分頁就跳去會員中心檢查**（`webSsoCheck`／`webSsoCheckDue` 遇到 `hasSavedWebLogin()` 直接略過）；未登入的人照舊每個分頁（5 分鐘節流）向會員中心詢問，會員中心還登入著就自動登入（共用中央登入）。④ 換發失敗（非網路問題）＝清除登入並清掉節流紀錄（`forgetSsoCheck`），下次開頁面立刻向會員中心詢問，會員中心還登入著就自動登回來。⑤ 開機時伺服器對保存的短期憑證回「未登入」：先用長期憑證換一張新的再問一次（`session.tsx`），不要讓使用者看起來被登出。**長期憑證本身的有效期限由會員中心決定**，行動大學無法延長（杜杜龍 2026-11-21 確認目標＝永久保持、只有手動登出才登出；要請中央配合的事項寫在 `docs/central-request-permanent-login.md`）；在會員中心按「登出所有裝置」，這裡會在下次換發時（最晚約 15 分鐘）自動變成未登入。
- **前台錯誤回報（杜杜龍 2026-11-21 同意）**：`src/lib/error-report.ts`（`installErrorReporting` 在根版面最早執行，接住網頁未處理的錯誤；一般 API 錯誤〔有 status〕不算）＋根版面 `ErrorBoundary`（任何頁面畫面出錯顯示「這個畫面暫時出了點問題／重新載入」並回報）＋`lazyPart` 的錯誤保護也回報。送到 `POST /api/v2/client-errors`（不用登入、不存資料庫、**不記會員身分**，只 `console.error("client error", …)` 寫進 Cloudflare 錯誤紀錄；同一來源每分鐘最多 10 則，前台每次開網站最多 5 則、同樣的只報一次）。查詢：Cloudflare 觀測紀錄搜尋 `client error`。
- **每週自動檢查錯誤紀錄（杜杜龍 2026-11-21 同意）**：每週一台灣時間上午由排程自動開一個 AI 工作，查 Cloudflare `learn` Worker 過去 7 天的伺服器錯誤（500、例外）與前台錯誤回報（`client error`），整理成白話摘要並推播通知杜杜龍；只回報、不自動改程式。
- **登入回傳頁「登入狀態已失效」修正（杜杜龍 2026-11-21 回報：登出後再登入常出現）**：網頁版登入（`api/central.ts`）進行中的暫存（`PENDING_KEY`、共用登入的 `SSO_PENDING`／`SSO_NEXT`）原本只放分頁暫存 `sessionStorage`，登入頁跳去 Google／會員中心再回來時若不是原本那個分頁（手機主畫面 App、分頁被系統回收、換視窗），暫存就不見了。現在一律用 `putTemp`／`takeTemp`：同時寫分頁暫存與 `localStorage`（跨分頁共用），讀完兩邊都清；暫存內有時間戳記，超過 10 分鐘仍視為失效，所以不會誤用舊資料。`app/auth/done.tsx`：① 只執行一次（`started` ref，避免重複執行第二次找不到暫存而報錯）；② 失敗時若其實已經登入（`hasSavedWebLogin()`），直接回首頁，不顯示錯誤。新增任何「跳到外部再回來」的流程，暫存都要用 `putTemp`／`takeTemp`，不可只放 `sessionStorage`。
- **取消「登入逾時」限制（杜杜龍 2026-11-21）**：行動大學 `api/central.ts` 不再限制登入要在 10 分鐘內完成（`finish` 與共用登入 `handleWebSsoReturn` 的時間檢查已刪除，只驗證 `state` 相符；一次性 nonce 是否有效由會員中心判斷）。會員中心自己的「登入逾時」畫面（id.hglobal1985.com）是中央的設定，**行動大學不能改**；要請中央放寬或取消的內容寫在 `docs/central-request-login-timeout.md`，杜杜龍貼給中央 AI 處理。
- **會員職務指派＝App 內直接修改中央會員的職務（杜杜龍 2026-11-21；中央串接指令 2026-11-21.1，第三章 17、檢查清單 31）**：設定 › 「會員職務指派」（`app/admin/staff-roles.tsx`）；入口只有中央判斷有權限的人才顯示（`GET /staff-roles/access`＝向中央 `GET /v1/eligibility/staff` 問一次，**任何非 200 都當沒有權限**）。後端 `central.ts` 的 `staffSearch`／`staffAssign`、API `GET /staff-roles`（不帶 q＝有職務的人；q 要 2～30 字）、`GET /staff-roles/center-members?center=`（依中心列出會員，轉呼叫既有的 `centerMembers`）、`PUT /staff-roles/:memberId`（body `{roles}`＝**事後完整清單**，成功回中央最新的 roles）。**一律用呼叫者本人的 App 會員 Token（不可用服務 Token）；職務選項用中央回傳的 `assignable_roles`，不寫死；不保存名單與搜尋字、不寫日誌（稽核紀錄也不寫）**。畫面三種找人方式：有職務的人（可依中心篩選）／依中心列出所有會員／搜尋姓名；點會員勾職務，送出前先彈確認面板（寫明新增／移除了哪些）；從「依中心」點進來時，當事人目前的職務可能還沒載入，所以先用姓名向中央查一次再開始編輯，避免把原有職務蓋掉（姓名不足 2 字查不到時視為沒有職務）。中央回應欄位名稱（`member_id`／`display_name`／`center`／`roles`／`assignable_roles`）依中央實際回傳寬鬆解析。測試 `tests/staff-roles.test.ts`。**這個版本沒能讀到中央 handoff 原文**（需要超級管理員的會員 Token），欄位格式如與中央實際不同，以中央為準調整 `central.ts` 的解析。
- **通知頁「審核」已處理紀錄改頭像清單（杜杜龍 2026-11-22，方案 A）**：沒有待審時顯示「沒有等待審核的申請」綠色卡；已處理依處理日期分組（今天／昨天／月日），每列＝申請人姓名首字頭像＋姓名＋欄位、下方「申請內容（審核者修改）· 審核 某某」、右側「通過／不通過」標籤與時間（`central-reviews.tsx`）。**名字消失修正**：審核時若待審紀錄的 `applicant_name` 是空的，用審核當下會員中心給的名字補上（`api.ts` 的 decision 更新）；先前已空白的舊紀錄無法回補。
- 【2026-12-06 已由 notices.md 取代】**通知頁整頁改方案 A（杜杜龍 2026-11-22）**：上方大標題「通知」；所有分頁（全部／審核／訂閱／留言）的通知依日期分組（今天／昨天／月日，`groupByDay`），每列＝分類圓形圖示（審核＝緞帶、留言＝對話、其餘＝鈴）＋標題（最多 2 行）＋內文 1 行＋右側時間與未讀綠點；未讀標題加粗。點一列照舊先彈摘要。審核分頁的已處理紀錄同樣風格。
- **已處理紀錄名字空白的補救（杜杜龍 2026-11-22 回報仍顯示「會員」）**：修正前存成空白的舊紀錄，`/central-reviews/history` 會借用「同一位申請人（`applicant_sub`）在其他紀錄裡有名字」的那個名字；行動大學不保存會員姓名表，所以同一人沒有任何有名字的紀錄時仍顯示「會員」（無法回補）。
- **審核紀錄可保存申請人姓名快照（杜杜龍 2026-11-22 決定放寬）**：行動大學的審核已處理紀錄（`review_log`）可以保存申請人姓名快照（不跟著改名）、申請內容快照（欄位、原值、申請值、修改後通過的值，含獎銜；杜杜龍 2026-11-22 追加）、結果、時間、審核者名稱；僅供查詢、不得用來判斷資格；仍不保存待審名單、搜尋字，日誌中不放姓名與申請內容。已請中央把串接指令三、16 與更新檢查清單第 28 項寫成明文（`docs/central-request-review-name-snapshot.md`）；中央回覆新版本號後，記得把 `central.ts` 的 `INTEGRATED_VERSION` 更新。
- **中央串接指令 2026-11-22.4（杜杜龍 2026-11-22）**：規則放寬（三、16 已處理紀錄可存姓名與申請內容快照、三、7 加註唯一例外），沒有新 API。`INTEGRATED_VERSION` 已改 2026-11-22.4。**會員刪除帳號（`member.deleted` → `purgeMember`）時**：待審的 `review_log` 刪除，已處理的只把 `applicant_name`、`from_text`、`to_text`、`final_text` 清成空白（結果、時間、審核者保留）。快照只供查詢、不得用來判斷資格；姓名與申請內容不寫日誌。**已知小處：** 申請人送出申請時行動大學會先留一筆「待審」紀錄（含申請的獎銜，用來對應審核與通知申請人），與中央「待審中的申請不保存」字面不完全一致，已回報杜杜龍。
- **待審紀錄不存申請內容（杜杜龍 2026-11-22 決定，照建議做）**：申請人送出獎銜／中心申請時，`review_log` 的待審紀錄只存「誰（`applicant_sub`、`applicant_name`）、哪個欄位、何時」，`to_text` 是空的（與中央「待審中的申請不保存」一致）；審核完成那一刻才寫入申請內容（`to_text`、`from_text`、`final_text`）。對應待審紀錄的順序：申請人編號＋欄位 → 欄位＋姓名 → 同欄位只有一筆待審。**舊的待審紀錄（修正前送出的）仍帶著內容，審核後照舊顯示。**
- **基本資料面板改三步驟時間軸，並整合手機推播（杜杜龍 2026-11-22，方案 E，改版圖已定案）**：首頁按頭像（或資料不全自動彈出）的 `ProfilePrompt`（`features/profile-prompt.tsx`）上方保留「前往會員中心完善更多資料」，下面是左側編號線的三個步驟（`Step`）：**① 手機推播**（`features/push-switch.tsx` 的 `PushSwitchRow`：這支裝置的開關，按下立刻生效、不用按儲存；iOS 沒加入主畫面、被拒絕、不支援等狀態只在下方多一行小字，文字來源 `PUSH_TEXT`，設定 › 通知設定頁也共用）**② 個人資料**（本名、暱稱、Email）**③ Amway 會員**（右上角「我是 Amway 會員」勾選，勾了才出現系統、中心、獎銜＋「無」）。**整個面板限制在一個畫面內、不出現捲軸**：已用 Playwright 驗證 390×844、360×740、390×667 都不捲動；欄位高度 `FIELD_H`＝40，間距已收緊，新增欄位時要重新用 667 高度驗證。本名標籤改為「本名（付費課程對帳用）」（舊文字含禁用的「購買」）。設定 › 通知設定頁的完整推播卡（含測試通知）保留。
- **基本資料面板改方案 B「三欄緊湊表單」（杜杜龍 2026-11-22，取代同日稍早的方案 E 三步驟時間軸）**：`profile-prompt.tsx` 由上而下：①「前往會員中心完善更多資料」（保留）②綠色橫幅的手機推播（`PushSwitchRow banner`，開關按下立即生效）③ 本名｜暱稱並排 ④ Email ⑤ Amway 卡（`amwayCard`）：「我是 Amway 會員」勾選，勾了才出現**系統｜中心｜獎銜三欄一列**（`listedCol`／`Dropdown pop`），每欄下面各一個「無」勾選框，三欄標籤列等高（`labelRow` minHeight 24）；窄欄的審核標籤縮成「通過／審核中」（`shortTag`），下拉選項面板寬 220 並依欄位靠左／置中／靠右展開（`Dropdown` 的 `pop`），選「其他」時自訂輸入框放在三欄下方整列。已用 Playwright 驗證 390×844、360×740、390×667 都不捲動、不截字（「寰宇」「新竹中心 122」完整顯示）。`Step` 時間軸元件已刪除。
- **基本資料面板「獎銜 > 系統 > 中心」與一批排版調整（杜杜龍 2026-11-23，取代方案 B 的欄位順序與標籤寫法）**：①三欄順序＝**獎銜｜系統｜中心**（`profile-prompt.tsx`）；獎銜一律可選（不再依賴系統與中心）；**中心只有系統是寰宇才能選**（`systemHg`＝所選系統在 `data.hglobalSystems` 內），其他系統、「無」或沒選時中心停用——選了非寰宇系統會自動把中心填「無」（`setSystem`；中央規定三欄必填、「無」算已填），沒選系統顯示「先選系統」，換回寰宇再清空。儲存仍依 系統→中心→獎銜 送出。②**中央目前還會擋「系統與中心都沒值就送獎銜」（422 `system_center_required`）**，所以這個規則必須由中央先改（中央是正本）；給中央 AI 的指令在 `docs/central-request-rank-system-center-order.md`，杜杜龍貼給中央後，等中央更新串接指令再把 `INTEGRATED_VERSION` 升版。③三個下拉：寬度剛好符合文字（欄位 `alignSelf: flex-start`、選項面板寬度＝最長選項估算寬、夾在螢幕內）、**移除搜尋框**、展開時整欄 `zIndex` 100 蓋在最上層（外框 View 也是堆疊層，要設在外框）。④「變更需再重新審核」固定顯示在標籤的**第二行**（`Label` 的 `note`；同排有第二行時其他欄用 `reserveNote` 留一行，下拉框才對齊）；審核標籤在窄欄縮成「通過／審核中」。⑤手機推播橫幅只剩超大標題「**強烈建議開啟手機推播**」（22 號粗體），已刪除「開課提醒、報名與審核結果」小字；已刪除「已勾選；要取消請到會員中心。」那行字（勾選後也不再顯示）。
- **「必填」標籤依目前選擇動態顯示（杜杜龍 2026-11-23）**：`profile-prompt.tsx` 的 `tagFor`／`missing`：勾了 Amway 才有必填；獎銜、系統空白才顯示「必填」；**中心只有系統是寰宇且空白才顯示「必填」**（非寰宇自動「無」、還沒選系統時中心不能選也不顯示）；送出的缺漏檢查（`missing`）同一套。中央會員同步的指令在 `docs/central-request-rank-system-center-order.md`「必填標籤」段。
- **系統選「其他」時隱藏中心欄、原位置改成自訂系統輸入框（杜杜龍 2026-11-23）**：`profile-prompt.tsx`：`sysCol.other` 為真時三欄的第三格不顯示中心，改顯示標籤「自訂系統」的輸入框（`setSystem` 寫入 `education_system`，中心依規則自動填「無」）；取代原本輸入框放在三欄下面整列的做法（中心選「其他」的自訂輸入框仍在三欄下方整列）。`anyNote`（預留第二行）不計入被隱藏的中心欄。中央會員同步指令見 `docs/central-request-rank-system-center-order.md`。
- **「我是 Amway 會員」列勾選後隱藏、勾「無」欄位寬度不變（杜杜龍 2026-11-23）**：`profile-prompt.tsx`：`amway`（已啟用或剛勾選）為真時整列勾選標題不顯示（只剩三欄；剛勾還沒儲存時要反悔請關閉面板重開）；`Dropdown` 的 `keepWidth`（獎銜勾「無」、系統勾「無」、中心勾「無」或被封鎖時）把欄位寬度鎖在最近一次正常顯示的寬度（`lastW`，量不到時 88），已用 Playwright 驗證勾「無」前後寬度完全相同。中央同步指令見 `docs/central-request-rank-system-center-order.md`。
- **中央串接指令 2026-11-23.2 已對齊（杜杜龍 2026-11-23 指示「照串接指令做」）**：重新讀取 https://id.hglobal1985.com/handoff/learn 比對六、檢查清單，新增的 34（欄位順序獎銜／系統／中心、中心只限寰宇、非寰宇自動送「無」）與 35（系統選「其他」顯示自訂系統、Amway 勾選列勾後隱藏、「無」寬度不變、必填標籤動態）早已在 #199～#202 做完，其餘項目沒有變動；這次只把 `central.ts` 的 `INTEGRATED_VERSION` 改成 `2026-11-23.2`，並修正兩處過時註解。取消 Amway 的入口：杜杜龍 2026-11-23 決定**不在行動大學加**，取消一律請會員到中央會員（取消會換掉會員編號），不要再詢問。
- **基本資料面板的手機推播橫幅改成「整列可點的打勾」（杜杜龍 2026-11-23，取代橫幅上的開關）**：`push-switch.tsx` 的 `PushSwitchRow banner`：標題「按此開啟手機推播」（開啟後變「手機推播已開啟」），整列（含標題、圖示）都能點，右側是打勾框（未勾 `square-outline`、已勾 `checkbox`）；**未開啟＝整列紅色（`c.danger`，含圖示與文字）、開啟後整列變綠色（`c.accent`）**；深色模式紅底改深色字。不能開啟的狀態（拒絕權限、不支援等）仍是紅列加下方一行說明。非橫幅版仍是開關。
- **基本資料面板自動彈出補強（杜杜龍 2026-11-23 再次要求：只要有欄位是「未選擇」，每次進入首頁與設定頁都自動彈出提醒）**：判斷仍是 `features/profile-gate.tsx` 的 `useProfileGate`（伺服器 `profileGaps`：沒勾 Amway 或 系統／中心／獎銜任一空白＝有缺）。補上漏洞：App 剛開啟時進首頁那一刻會員資料還沒載入，以前會直接略過（要切分頁再回來才彈）；現在用 `pending` 標記「這次進入畫面還沒判斷過」，資料一到就補判斷一次，判斷過（或離開畫面）後就不會再因資料重新整理而彈出。關掉面板後，下次再進入首頁或設定頁仍會彈，直到填完。
- **基本資料：本名必填、Email 非必填（杜杜龍 2026-11-23）**：①「本名（付費課程對帳用）」（`legal_name`）沒填時顯示橘色「必填」標籤、按儲存時整列橘框並擋下；伺服器 `profileGaps`（`central.ts`）也把空白本名算成「資料不全」（回 `"本名"`），所以本名沒填，每次進首頁與設定頁都會自動彈出面板（暫時讀不到個人資料時不誤報）。②Email 自動帶入 Google 信箱（中央預設）、**不是必填**：不顯示必填標籤、不列入提醒、可以自行修改或清空。測試：`me-fresh.test.ts` 案例④。
- **基本資料面板四項修正（杜杜龍 2026-11-23）**：①手機推播橫幅按下去**立刻變綠**（`push-switch.tsx` 樂觀更新：先把畫面切成「已開啟」，再向瀏覽器與伺服器登記；登記結果回來才校正，失敗退回原狀並顯示原因）。②獎銜／系統／中心三欄改**等寬三等分、上下對齊**（`profile-prompt.tsx` 的 `colBox`＝`flex:1`；`Row fixed` 永遠保留透明外框，有沒有橘框都不位移；下拉觸發鈕填滿欄寬，取代 2026-11-23 的「寬度剛好符合文字」與「勾無鎖寬」）。③三欄的下拉文字至少要看得到 2 個完整中文字，其餘才用「…」（欄內左右內距 8、箭頭 14）。④Email 自動帶入會員的 **Google 登入信箱**：中央 `GET /v1/me/profile` 的 `info.google_email`（`central.ts` 的 `googleEmail`，只即時回給本人、不保存）；中央聯絡信箱還是空的時，面板預先填入，「原本的值」仍是空的，所以按儲存會一併寫回中央；Email 仍非必填。
- **「會員中心」入口一律叫「完整版會員中心」（杜杜龍 2026-11-23）**：設定頁帳號區的入口標題（`me.tsx`）、「前往完整版會員中心」（`profile-prompt.tsx`，杜杜龍 2026-11-23 再縮短，不加「完善更多資料」）、刪除帳號的說明與完成提示，凡是指「帶會員去中央會員網站」的連結文字都用這個名稱；一般說明句（例如「依你在會員中心的資料判斷資格」）仍寫「會員中心」。
- **（已實作，見下一條「App 內直接刪除帳號已完成」；這條是當初的背景）App 內直接刪除帳號（杜杜龍 2026-11-23 指示；等中央開放後才能做）**：杜杜龍要求按「刪除帳號」就直接刪除並清空所有資料（含中央會員資料），不再帶去中央網站二次操作，且所有串接中央的 App 都比照。查中央 OpenAPI：`POST /v1/me/delete-account` 只限會員網站 session、需 10 分鐘內重新登入，App 的 Bearer token 不能呼叫，所以**中央必須先改**；給中央的指令在 `docs/central-request-in-app-delete-account.md`（杜杜龍貼給中央）。中央更新串接指令（預期新增標準 `in_app_delete`）後，行動大學才改流程：確認 → 重新登入（中繼 `purpose=delete_account`）→ 呼叫中央刪除 → 成功才 `purgeMember` 並登出；中央失敗不動本 App 資料。在那之前維持現狀（刪本 App 資料並帶去「完整版會員中心」），不要自己想辦法繞過。
- **App 內直接刪除帳號已完成（杜杜龍 2026-11-23；中央串接指令 2026-11-23.3，`INTEGRATED_VERSION`＝`2026-11-23.3`，標準代碼 `in_app_delete` 已列入回報）**：設定頁「刪除帳號」＝二次確認（寫明「會刪除你在所有寰宇 App 的帳號與資料…無法復原」）→ 重新驗證 → 中央刪除 → 成功才清本 App 資料。①重新驗證在 `api/central.ts` 的 `startDeleteReauth`：`POST /v1/auth/nonce` → 開 `/auth/google/start?...&purpose=delete_account`（手機用系統登入視窗；網頁整頁導向，回 `/auth/done`，`pending.purpose="delete"`，`finishWebReturn` 不登入、改拿 reauth_token 暫存 `takeReauthToken`，由 `auth/done.tsx` 接著刪除）→ `POST /v1/auth/reauth`（帶會員 Access Token，必須同一個 Google 帳號，否則 403）→ `reauth_token`（10 分鐘）。②刪除走我們伺服器 `POST /me/delete-account {reauth_token}`（`api.ts`）：伺服器用會員自己的 Token 呼叫中央 `POST /v1/me/delete-account`（`centralDeleteAccount`），**中央成功才 `purgeMember`**；中央拒絕（409 最後一位超級管理員、403 等）完全不動本 App 資料並把中央的白話 `message` 原樣顯示；中央 401 reauth_required 轉成 422（避免 App 當成登入過期重試）。③成功後 `session.tsx` 的 `deleteCentralAccount` 清本機登入與快取，回登入狀態。④不再開啟 `/my/edit`；測試帳號（demo）仍走舊的 `DELETE /me`。測試：`tests/delete-account.test.ts`。
- **基本資料面板儲存後要立刻更新會員資料（杜杜龍 2026-11-23 回報「本名按儲存後再進來又變空白」）**：首頁／設定頁保存的是開啟 App 時 `/me` 帶來的舊資料（含 `profileForm`、`profileMissing`），面板儲存成功後沒更新，再開面板就看到舊值、還會再誤判「資料不全」彈出。現在 `profile-prompt.tsx` 儲存成功後呼叫 `refreshMember(0)` 再關閉。
- 【2026-12-06 已由 notices.md 取代】**通知頁：審核相關而且還沒處理的一律永遠置頂（杜杜龍 2026-11-23）**：伺服器 `GET /notifications` 對每則通知多回 `pending`（`Notice.pending`）：只有**審核分類**（`noticeCategory`＝review）的通知才可能是 pending——連到 `/admin/orders/<報名編號>` 的「有新的報名待審核」，看**那筆報名現在是不是還在待審**（就算已讀也算，別人處理掉就不再置頂）；其他審核通知（申請有結果、等待審核等）**沒讀＝pending**，讀了就回到下面依日期排列。`app/(tabs)/notices.tsx`：在「全部」與「審核」兩個分頁，pending 的通知集中放在最上面的「等待處理的審核（N）」綠框區塊（圖釘圖示、新的在前），其餘照舊依日期分組；「全部」分頁另外在最上面放一張「有 N 筆獎銜／中心申請等待你審核」的置頂卡（中央待審申請，點了切到「審核」分頁）。訂閱、留言分頁不置頂。測試：`tests/notice-pin.test.ts`。
- **通知「審核」的申請卡顯示本名與上手（杜杜龍 2026-11-23）**：`GET /central-reviews`（api.ts）在中央回傳的每筆申請上，用申請人的 `member_id` 加上 `legal_name`（`lookupLegalNames`，central.ts，獨立查詢，欄位要在中央「平台設定」勾選，沒勾就只顯示暱稱）、`upline_platinum`、`upline_diamond`（`lookupUplines`）；標題用 `applicantLabel(本名, 暱稱)`＝「本名（暱稱）」，卡片多一行「上手白金：…　上手鑽石：…」（有申請人編號就一定顯示，沒資料顯示「未提供」）。全部即時讀取、只放記憶體 10 分鐘，不寫資料庫與日誌。「已處理的申請」紀錄沒有加。
- **「已處理的申請」也顯示本名與上手（杜杜龍 2026-11-23）**：`GET /central-reviews/history` 依紀錄的申請人編號（`review_log.applicant_sub`）即時向中央讀 `legal_name`、`upline_platinum`、`upline_diamond`（同樣不保存、記憶體 10 分鐘）；每列名稱用 `applicantLabel(本名, 暱稱)`，下方多一行「上手白金：…　上手鑽石：…」（沒資料顯示「未提供」；舊紀錄沒有申請人編號的不顯示這一行）。回傳不含編號本身，只有 `has_member`。
- **基本資料面板加「上手白金、上手鑽石」（杜杜龍 2026-11-23）**：勾了「我是 Amway 會員」後，在獎銜／系統／中心三欄下面多一列兩欄並排的輸入框（選填、不列入必填與自動彈出判斷）。輸入時呼叫中央關聯詞（`GET /me/vocab?pool=upline_platinum|upline_diamond`，後端 `centralSuggest` 轉 `/v1/vocab/suggestions`），建議清單（`SuggestList`）顯示在兩欄下方整列，點一列填入，也可自己打。儲存走 `PUT /me/central-profile` 的 `changes`，後端 `centralWriteField` 寫到中央 `PUT /v1/me/amway/fields/upline_platinum|upline_diamond`；值取自 `GET /v1/me/amway` 的 `fields.*`（`centralProfileView` 回傳）。行動大學只轉手、不保存。**中央已確認（2026-11-23）：路徑、格式與關聯詞池名稱都正確，不需改動。**欄位是文字、最長 50 字、不需審核（回 `status: not_required`）；沒勾 Amway 回 403 `amway_disabled`、文字過長或含控制字元回 422 `invalid_field`；中央詞庫有相同寫法（不分大小寫、全半形）會換成詞庫寫法，所以儲存後一律以中央回傳的值為準（面板儲存後本來就重讀）；關聯詞 `q` 空白時不回清單（面板只在有輸入時才查）。
- **基本資料面板調整（杜杜龍 2026-11-23）**：①刪除 Email 欄位（面板不再顯示、也不再寫 Email 到中央，`changed` 排除 `contact_email`）。②上手白金／上手鑽石的關聯詞改成**往上展開**的選單，樣式同上方下拉（2px 綠框、陰影、44 高的列），不再是下方的 `SuggestList`。③上手白金的關聯詞同時來自 `upline_platinum` 與 `upline_diamond` 兩個詞庫（合併去重）；上手鑽石只用自己的。④所有「無」勾選框與文字縮小（圖示 18、字 13）。
- **基本資料面板版面再調整（杜杜龍 2026-11-23）**：①刪除暱稱欄位；原位置改放**縮小版手機推播**（`PushSwitchRow banner compact`：單行 40 高、「開啟推播／推播已開啟」、整列可點、未開紅／已開綠），本名欄縮成約四個中文字寬（128），標籤只寫「本名」。②「上手白金｜上手鑽石」整列移到「獎銜｜系統｜中心」上方。③**全部欄位都必填、不再顯示「必填」橘色膠囊**（審核中／審核通過標籤照舊）：本名、（勾 Amway 後）上手白金、上手鑽石、獎銜、系統、中心沒填，按儲存會擋下並把該欄標橘框，只能填完再存或按「關閉」。伺服器的「資料不全」自動彈出判斷（`profileGaps`）**沒有**把上手兩欄加進去（沒有上手的會員無法填，會一直彈出）；若要連彈出條件一起改，需先問杜杜龍。
- **自動彈出條件加入上手白金、上手鑽石（杜杜龍 2026-11-23，取代上一條末段）**：`profileGaps`（central.ts）勾了 Amway 後，獎銜、系統、中心、上手白金、上手鑽石任一空白就算「資料不全」，每次進首頁／設定頁自動彈出面板。
- **上手關聯詞選單位置與推播對齊（杜杜龍 2026-11-23）**：①上手白金、上手鑽石的關聯詞各自顯示在**自己欄位的正上方、與欄位同寬**（量欄位位置 `measureInWindow`，輸入、鍵盤升起後會重量）。②網頁版用 `createPortal` 掛到 `document.body`、`position: fixed`、`zIndex 30000`，不會被上拉視窗邊緣或捲動區裁切；原生版退回絕對定位。③縮小版推播與本名輸入框底部對齊（拿掉多餘的下內距）。
- **基本資料面板的手機通知橫幅、系統字體不放大、面板底部（杜杜龍 2026-11-24）**：①`push-switch.tsx` 橫幅文字固定「按此開啟手機通知」（開啟後「手機通知已開啟」），左邊鈴鐺與底部主選單「通知」分頁同款 Ionicons（未開＝`notifications-outline`、已開＝`notifications`）。②**手機系統的字體放大、顯示放大、輔助使用都不可影響 App 版面**：`lib/global-scale.ts` 把 Text／TextInput 預設 `allowFontScaling=false`、`maxFontSizeMultiplier=1`，網頁另有 `text-size-adjust:100%` 與鎖定 viewport；不可再開放任何跟著系統放大的功能。（唯一例外：杜杜龍 2026-11-24 指示的「至尊模式」勾選「跟著手機的字體大小」時，見 `elder-mode.md`；超派模式仍完全不跟系統。）③`BottomSheet` 在網頁開啟時把 `html` 底色改成面板同色（關閉還原），避免加到主畫面的 App 在面板下方露出底部選單的綠色塊。④尚待中央：「前往完整版會員中心」不再要求選 Google 帳號、獎銜／中心申請的審核通知派送規則（中心「無」或系統非寰宇只給寰宇秘書與杜杜龍），需求在 `docs/central-request-account-link-and-review-routing.md`，杜杜龍貼給中央 AI，中央回覆前不要自己猜做法。
- **開啟完整版會員中心不再選 Google 帳號、中央串接指令 2026-11-24.1（杜杜龍 2026-11-24）**：`api/central.ts` 的 `accountCenterUrl()`＝每次先 `sso/start`→`sso/web-code`（單次、2 分鐘，不快取）→ 開 `/auth/sso/adopt?c=&app_id=learn&return=https://id.hglobal1985.com/my/edit`（`return` 中央只接受 `/my/edit` 與 `/my/<會員編號>`）；沒登入或任何一步失敗才直接開 `/my/edit`。`features/account-link.ts` 的 `openAccountCenter` 網頁版用整頁導向（非同步取碼後開新分頁會被瀏覽器擋）、App 用系統瀏覽器。審核通知的派送（沒有實際中心或系統非寰宇只給秘書與超級管理員）由中央處理，App 不用改，前一條提到的需求文件已結案；`INTEGRATED_VERSION` 已改 `2026-11-24.1`。
- **中央審核規則改版、串接指令 2026-11-24.2（杜杜龍 2026-11-24）**：獎銜只要不是「無」一律進審核；系統是寰宇時中心也要審核（含明確勾「無」）；系統不是寰宇時中心自動「無」、不審核；送出後欄位 `status` 為 `pending`（顯示「審核中...」），原值維持有效、沒有舊值就是空白。**行動大學不可再寫死「寰宇＋中心才審核」或預期獎銜立刻生效，審核列表、通知派送、狀態標籤一律以中央回傳為準**（`profile-prompt.tsx` 的標籤看 `pending_value` 或 `status==="pending"`）。通知派送由中央處理（寰宇加實際中心→該中心審核員；其他→只給總部秘書與超級管理員）。`INTEGRATED_VERSION` 為 `2026-11-24.2`，檢查清單 37（開啟會員中心免選 Google）、38（審核規則）已對齊。
- 【2026-12-06 已由 notices.md 取代】**通知頁標籤改版（杜杜龍 2026-11-24，兩種模式都適用，取代前面「全部／審核／訂閱／留言」）**：標籤順序「留言 > 訂閱 > 審核 > 成就」，**沒有「全部」**。後端 `noticeCategory` 新增 `achievement`（標題「獲得學習徽章」，原本是 other）；前端把 `other` 歸到「訂閱」。預設停在第一個有未讀的標籤（沒有就留言）。「審核」置頂區與中央申請照舊；原「全部」裡的中央申請置頂卡已移除（審核標籤有紅點）。**成就標籤**：畫面上看到的成就通知自動標已讀，不必點開（網頁用 IntersectionObserver，每列進入畫面 50% 即標；App 無觀察器時開啟 1 秒後標）。
- **自訂系統含寰宇旗下中心名稱（串接指令 2026-11-24.3，第 39 項；杜杜龍 2026-11-24）**：詞清單與提醒範本**一律讀中央**，不寫死：`central.ts` 的 `hglobalCenterWords(token)` 讀 `GET /v1/amway/field-definitions` 裡 key=`education_system` 的 `hglobal_center_words`（詞陣列）與 `hglobal_center_message`（範本，`{word}` 換成命中的詞），隨 `centralProfileView` 回給畫面（`ProfileForm.hglobalCenterWords／hglobalCenterMessage`）。畫面（`profile-prompt.tsx`）：系統選「其他」的自訂輸入框下方，文字**包含**任一詞（不分大小寫）就即時顯示提醒（不阻擋輸入）；**讀不到清單就不提醒、不退回寫死的詞**。儲存時中央擋下（`PUT /v1/me/amway/fields/education_system` 回 422、`details.reason=use_hglobal_center`）：`centralWriteField` 回傳 `reason`，`PUT /me/central-profile` 不當一般錯誤、把中央 `message` 原文放進回應的 `systemNotice`，畫面顯示在自訂系統輸入框下方（改系統欄就清掉）；不自動重試、不自行改成寰宇、不修改任何會員既有資料。`INTEGRATED_VERSION` 為 `2026-11-24.3`。原先給中央的指令 `docs/central-request-custom-system-words.md` 中央已實作完成。
- **〔已被 2026-12-07「網站正在升級中」取代〕「網站功能正在升級中」統一提示文字（杜杜龍 2026-11-24 改文字，取代「系統功能正在升級中，請稍後幾分鐘後再試」）**：全站「網站暫時無法服務」一律顯示 **「網站功能正在升級中、請稍候再試」**，常數 `UPGRADING_MSG` 定義在 `launch/src/contract.ts`（後端、App 共用；`api/client.ts` 再匯出）。用在：①後端 500 與所有 `central_unavailable`（會員中心連不上）；②`api/client.ts` 伺服器沒回正常結果；③`api/central.ts` 登入服務連不上與維護中（`app_unavailable`）；④整頁「暫時無法載入」`ErrorView`（`ui/state-views.tsx`）說明文字一律用它，連「請先登入」這類登入失效訊息也用同一句（部署更新期間連線被重置），只有「找不到」「沒有權限」等有明確原因的白話訊息照常顯示；⑤中心分頁「暫時看不到中心清單」。**不改的**：網路不通「網路連線不穩定，請稍後再試」（是使用者自己的網路）、單項動作失敗（下載失敗、影片載入失敗、儲存失敗…）、管理頁的 Mux／Cloudflare 連線訊息。**新增任何整頁錯誤或服務不可用的畫面，一律用 `ErrorView` 或 `UPGRADING_MSG`，不可另寫文字。**
- **「網站正在升級中，請3分鐘後再試」＋升級動畫：全生態系統唯一一份（杜杜龍 2026-12-07 永久，取代 11-18、11-24 兩條）**：杜杜龍在 AI 部署更新時操作，看到「暫時無法載入／網路連線不穩定，請稍後再試」嚇一跳，要求網站暫時無法使用時一律改成這句＋升級圖示動畫，文字與圖示全站統一、元件化、不可有多種版本。
  - **文字唯一一份**：`packages/server-shared/src/upgrading.ts`（`UPGRADING_TITLE`「網站正在升級中」、`UPGRADING_HINT`「請3分鐘後再試」、`UPGRADING_MSG` 兩句合起來、`OFFLINE_MSG`、`isUpgradingMessage()`、`networkFailMessage()`）。行動大學 `contract/admin.ts` 與繳作業 App `api/client.ts` 只是轉出；後端 500（行動大學、繳作業）、所有 `central_unavailable`、會員中心維護中（`app_unavailable`）都用 `UPGRADING_MSG`。
  - **畫面唯一一份**：`UpgradingView`（`packages/ui/src/ui/upgrading-view.tsx`，兩款 App 共用）：圓形徽章裡三個向上箭頭由下往上依序亮起、外圈虛線環慢慢轉＋標題＋「請3分鐘後再試」＋「重新整理」（沒給 onRetry 時網頁版重新載入整頁）；`compact` 用在面板、分頁小區塊。整頁錯誤 `ErrorView` 收到升級類訊息（含舊版文字、空訊息、登入失效）自動改顯示它；只有「找不到」「沒有權限」「目前沒有連上網路」這種有明確原因的才顯示「暫時無法載入」＋原因。
  - **連線失敗（fetch 丟出例外）**：`networkFailMessage()`＝瀏覽器回報離線（`navigator.onLine === false`）才說「目前沒有連上網路，請檢查網路後再試」，其他一律當作網站升級中（部署更新期間最常見）。行動大學 `api/client.ts`（含上傳）、`api/central.ts`、共用 `lib/central-client.ts`、繳作業 `api/client.ts` 都照做。
  - **已改用的地方**：行動大學所有 `ErrorView`（整頁讀取失敗，約 110 處）、`lazyPart` 功能下載失敗（原「這個功能載入失敗，請重新整理網頁後再試一次」）、通知頁「繳作業」分頁讀不到（原「暫時讀不到繳作業的通知」）、相簿與食譜讀取失敗（原「讀取失敗，請稍後再試」）、圖片資訊讀取失敗；繳作業 App 17 個整頁讀取失敗（`LoadFail`＝同一個 `ErrorView`，原直接顯示錯誤字串）、信箱「行動大學」分頁讀不到（原「暫時讀不到行動大學的通知」）。
  - **不改的**：單項動作失敗（下載、分享、上傳、儲存失敗）、影片播放失敗（Mux／YouTube）、管理頁 Mux／Cloudflare 連線訊息——這些不是網站升級造成。**新增任何「讀不到資料／服務暫停」的畫面一律用 `ErrorView` 或 `UpgradingView`，不可另寫文字或另做圖示。**
- **已填寫（鎖住）的個人資料欄位，文字跟欄位一樣淡化（杜杜龍 2026-11-26）**：至尊模式的會員中心頁（`ProfilePrompt` 的 `inline` 檢視狀態，`readOnly`＝尚未按「編輯」）整組欄位本來就整體淡化（`opacity 0.8`、不能點）；現在裡面的文字也一起變淡：輸入框文字改用 `c.textMuted`（`FadedForm` context，`Input` 讀取，並設 `editable=false`）、上手白金／鑽石欄（`SuggestField`）傳 `inputStyle` 淡色、獎銜／系統／中心下拉（`Dropdown`）傳 `disabled`（共用元件的 disabled 就是淡色字）。按「編輯」後恢復正常。新增個人資料欄位時要沿用這個做法。
- **獎銜徽章「又灰又小」的查證與調整（杜杜龍 2026-11-26，`features/rank-badge.tsx`）**：查過中央的徽章圖（例如鑽石 `f_diamond.png`，380×720）本身就是銀灰色、圖案只佔畫布中間約 64% 高，**我們程式沒有套任何透明度或淡化**。所以只調整顯示：網頁版加 `filter`（略提高對比與飽和度＋一圈細深色描邊陰影，`CONTRAST_FILTER`），淺色徽章在白底上也看得出輪廓；至尊模式頁的獎章放大到 1.8 倍。**不改圖、不存圖、不自己新增徽章**（圖仍以中央的 `rankBadge`／`rankBadgeArt` 為準）；若杜杜龍覺得圖本身太淡，要請中央更換圖檔。
- **登入永不過期（杜杜龍 2026-11-27；中央串接指令 2026-11-27.1）**：中央已把 Refresh Token、共用登入改成沒有期限，只有登出、登出所有裝置、停權、刪除帳號才結束。App 端不可自己設登入期限。行動大學網頁版本來就存 localStorage＋跨分頁加鎖；繳作業系統網頁版也從 sessionStorage 改成 localStorage＋跨分頁加鎖（`apps/homework-app/src/central/auth.ts`）。
- **審核清單、職務清單短暫快取（杜杜龍 2026-11-27）**：`central.ts` 的 `centralReviews`、`staffSearch`（不帶搜尋字時）同一人 60 秒內只問中央一次（只放記憶體）；`centralDecide`、`staffAssign` 會立刻清掉快取。原因：中央的稽核紀錄有一半以上是這兩份清單被反覆查詢。

## 前台錯誤統計送中央（杜杜龍 2026-11-27，生態系統功能 3）
- 兩個 App 的 `/client-errors` 收到前台錯誤後，除了寫 Cloudflare 錯誤紀錄，還用 `packages/server-shared/src/error-digest.ts` 在記憶體累加「種類＋頁面路徑＋次數」，約每 30 秒（有新錯誤進來時才檢查）批次 POST 到中央 `/v1/apps/<app_id>/error-reports`（不帶 Token）。
- 絕不送錯誤訊息、堆疊、網址參數、個資；送失敗或 429 就丟掉；中央沒讓這款 App 參與時會回 accepted 0。版本號固定寫在各 App 的 `central.ts`（行動大學對應 `apps/mobile/app.json`），改版時一起改。
- 前台回報的種類對應在 `digestKind()`；新增前台錯誤種類時要一起補。
- 兩個 App 的 `INTEGRATED_VERSION` 尚未升到 2026-11-27.4 以上（還有備份、截圖等項目沒逐項核對），升版前要照串接指令「六」檢查清單逐項做完。
- **巡檢手機推播（杜杜龍 2026-11-27，中央串接指令 2026-11-27.8，三、18 (2)）**：中央網站巡檢掛了／恢復時，對超級管理員送 webhook 事件 `eco.alert`（每位一則，`member_id`＋`detail:{name, alert: down|recovered, note}`，不含個資）。行動大學在 `routes/system.ts` 的 `/central/webhook` 收到後，替該會員發站內通知（標題「網站打不開：名稱」或「網站已恢復：名稱」，連到 `/notices`），既有的推播流程（`flushPushes`）再推到他已開啟推播的裝置。格式不對的事件只回 2xx 忽略；重送由 `central_events` 去重。收件人是中央指定的超級管理員本人，行動大學不另做角色對應。

- **每週備份（生態系統功能 4，杜杜龍 2026-11-27，串接指令 三、18 (4)）**：共用模組 `packages/server-shared/src/weekly-backup.ts`（兩個 App 同一份）；行動大學 `apps/launch/src/weekly-backup.ts`（`LAUNCH_BACKUP_TABLES`，R2 bucket `learn`）、繳作業系統 `apps/homework-api/src/weekly-backup.ts`（`HOMEWORK_BACKUP_TABLES`，bucket `check`）。排程在台北 03 點那一次才向中央讀 `GET /v1/apps/<app_id>/config` 的 `config.eco_features.weekly_backup`（`enabled`、`weekday`、`keep`；沒有或關閉就不備份），到設定的星期就把「明確列出的資料表與欄位」匯出到 `backups/<台北日期>/`（`<表>.<序號>.ndjson` 每檔最多 5000 列、`README.txt` 還原說明、最後才寫 `manifest.json`；今天的 manifest 已存在就略過＝同一天只做一次），只留最近 `keep` 份。**新增資料表預設不備份**：要備份就加進該 App 的 `*_BACKUP_TABLES` 並確認沒有 Amway、Token、密碼雜湊、邀請碼、暫存與快取欄位（測試 `tests/weekly-backup.test.ts` 會檢查欄位真的存在、沒有敏感欄位名稱）。失敗：寫日誌＋站內通知（行動大學通知管理員角色；繳作業系統沒存超級管理員名單，通知各活動的管理員）。備份只存在 R2，不放公開程式庫、不貼進對話或 Issue；還原須杜杜龍核准（先在測試環境驗證）。後台「還原按鈕」尚未做。

## 備份還原（杜杜龍 2026-11-27；行動大學與繳作業系統都已完成）
- 共用模組 `packages/server-shared/src/backup-restore.ts`：列出備份（只列有 manifest.json 的日期資料夾）→ 預覽（只讀，核對資料表／欄位／主鍵）→ 還原。每週備份的匯出邏輯抽成 `exportBackup`，還原前的安全備份共用它。
- **還原正式資料須杜杜龍核准**：只給超級管理員；呼叫端必須要求輸入備份日期當確認字樣（`confirm`）；還原前自動把現況匯出到 R2 `backups/pre-restore-<時間>/`（每週備份的清理不會刪它，一般備份清單也不列它）；任何檢查不過就中止、不動資料；行動大學稽核紀錄只寫張數與還原前備份位置，繳作業系統（沒有稽核表）只寫不含資料內容的日誌。
- 還原方式：先 `UPDATE`（依主鍵）已存在的列，再 `INSERT OR IGNORE` 補回已被刪的列；**不可改用 INSERT OR REPLACE**（會觸發 ON DELETE CASCADE 把子表刪掉）。備份之後新增的資料不會被刪；沒有主鍵的表不還原；備份檔含清單外的資料表或欄位一律拒絕。**必填欄位刻意不在備份清單內的列（例如繳作業系統活動的加入代碼）被刪後補不回來**，回傳 `not_restored` 計數，畫面會提示要開發人員處理。
- 網址（兩個 App 相同）：`GET /admin/backups`、`GET /admin/backups/<日期>`（預覽）、`POST /admin/backups/<日期>/restore`（body `{confirm}`）。行動大學 `apps/launch/src/backup-admin.ts`；繳作業系統 `apps/homework-api/src/routes/backups.ts`。測試：launch／homework-api 各一份 `tests/backup-restore.test.ts`。
- 畫面：共用面板 `packages/ui/src/features/backup-restore.tsx`（`BackupRestorePanel`，只要傳 `request`）；行動大學「設定 › 備份還原」（`app/admin/backups.tsx`），繳作業系統「我的 › 管理 › 備份還原」（`app/settings/backups.tsx`），只有超級管理員看得到入口。流程：選日期 → 預覽 → 輸入日期 → 確認面板（`confirmSheet`）→ 還原。**沒有對正式資料真的還原過**；第一次要在有正式備份後，先在測試環境驗證。

## 串接版本 2026-11-27.8 逐項核對（杜杜龍 2026-11-27；三個 INTEGRATED_VERSION 已升）
- 照串接指令「六」逐項核對行動大學與繳作業系統：新增項目 40～45 都已符合——登入永不過期（沿用 .2 時的實作）、生態系統功能讀 config.eco_features、`.github/dependabot.yml` 每週、版本網址回報 sha、前台錯誤批次回報、每週備份、巡檢推播。
- 繳作業系統這次補上 `eco.alert`（`apps/homework-api/src/api.ts` webhook）：替事件的 `member_id`（超級管理員本人）發站內通知，手機推播走既有流程；不認得的事件仍回 2xx。**尚未用真的巡檢警報實測**（要中央後台對 check 設定 webhook 網址與簽章金鑰）。
- 沒有逐字比對的部分（沿用前一版的結論）：項目 1～39 在 2026-11-27.2 已核對過，之後沒有改動登入、資格、會員資料頁的程式。

## 通知頁「繳作業」分頁（杜杜龍 2026-11-28，做法 A：即時讀、不存副本）
- 行動大學「通知」頁多一個分頁「繳作業」（排在成就之後），顯示寰宇繳作業系統裡這位會員的所有通知；**行動大學不存副本**，已讀只有一份（在繳作業那邊），在這個分頁點開或「全部標為已讀」會透過橋接寫回繳作業。點通知 → 摘要面板 → 「前往查看」用瀏覽器／系統開啟繳作業系統對應頁面（`https://homework.hglobal1985.com` ＋通知的站內路徑）。
- 橋接：`packages/server-shared/src/app-bridge.ts`（`bridgeAuthorized` 常數時間比對 Bearer、`bridgePost` 逾時 5 秒）。兩個 Worker **各設同一個 Cloudflare Secret `APP_BRIDGE_SECRET`（至少 16 字元，由杜杜龍設定，不貼進對話、不放程式庫）**；沒設或不對一律拒絕（繳作業回 401；行動大學顯示「暫時讀不到繳作業的通知」）。
- 行動大學：`apps/launch/src/homework-notices.ts`＋`routes/my.ts` 的 `GET /notifications/check`、`POST /notifications/check/read`（要放在 `/notifications/<id>/read` 之前）；會員編號一律用行動大學已驗證的登入（`requireMember`），不收前端傳的；回傳的連結只收站內路徑（`/` 開頭），否則改成 `/`。繳作業：`apps/homework-api/src/routes/bridge.ts`（`POST /api/internal/notices`，body `{member_id, action: list|read|read_all, id?}`，不走一般登入、只讀只改該會員自己的通知）。
- 手機畫面：`app/(tabs)/notices.tsx` 五個分頁並排（留言、審核、訂閱、成就、繳作業），標籤角標＝繳作業未讀數。
- 以後別的 App 要把通知放進行動大學，照同樣做法（內部橋接＋即時讀），不要另存副本。

## 串接版本 2026-11-28.2 核對（杜杜龍 2026-11-28；三處 INTEGRATED_VERSION 已升）
- 檢查清單 46（內部橋接）：行動大學只用已驗證登入的會員編號呼叫、逾時 5 秒、不存副本；繳作業用 `bridgeAuthorized` 常數時間比對 Bearer、沒設或不對 401、只回該會員自己的通知；密鑰只在 Worker Secret `APP_BRIDGE_SECRET`，不在程式庫與日誌。
- 檢查清單 47（高度危險動作輸入 ok）：兩個 App 沒有瀏覽器內建 `confirm`／`Alert`；高度危險動作都用 `typeOk`（清單見 `docs/rules/ui-modules.md`）。
- 尚未實測：設好 `APP_BRIDGE_SECRET` 後的端到端、輸入 ok 視窗在手機上的操作。

## 永久取消二次登入（杜杜龍 2026-11-28，串接版本 2026-11-28.3）
- 全生態系統（含未來所有 App）**永久取消**「為了安全再要求重新登入 Google（二次登入）」，包含會員刪除帳號。新增任何功能都不要再加這類要求；高度危險動作一律用「輸入 ok」確認（`docs/rules/ui-modules.md`）。
- 會員刪除帳號：確認視窗輸入 ok → 直接 `POST /v1/me/delete-account`（body `{}`）。行動大學 `POST /me/delete-account` 不再收 `reauth_token`；手機端 `startDeleteReauth`、`takeReauthToken`、`/auth/done` 的刪除回傳分支都已移除；繳作業 `deleteAccount()` 直接呼叫。中央端 `reauth_token` 已不再檢查（舊版 App 帶了也忽略）。
- 後台管理員的危險操作用 passkey 確認（杜杜龍同意），第一把 passkey 不要求剛登入過。

## 通知橋接是雙向的：繳作業通知頁的「行動大學」分頁（杜杜龍 2026-11-28）
- 同一把 `APP_BRIDGE_SECRET` 雙向共用：行動大學讀繳作業的通知（通知頁「繳作業」分頁），繳作業也讀行動大學**指定類別**的通知（繳作業通知頁「行動大學」分頁，類別選項：留言、審核、訂閱、成就，預設只有留言；選擇目前只在這次開啟畫面時有效，沒有存起來）。
- 行動大學接收端：`apps/launch/src/bridge-notices.ts`＋`routes/system.ts` 的 `POST /internal/notices`（`api.ts` 的 `NO_SESSION` 要含 `internal/notices`）：Bearer 常數時間比對、沒設或不對 401；只回該會員**自己**的通知（`recipient_sub`，不含管理員／會長的角色通知）、只收已知類別、已讀只能改選中類別裡的；測試 `tests/bridge-notices.test.ts`。
- 繳作業：`apps/homework-api/src/routes/bridge.ts` 的 `GET /notices/learn?categories=`、`POST /notices/learn/read`（會員編號用繳作業已驗證的登入）；畫面 `apps/homework-app/app/(tabs)/notices.tsx` 的「作業／行動大學」分頁。不存副本、點通知用瀏覽器開啟行動大學對應頁面。
- 以後別的 App 要互通通知照同樣做法：每個接收端只回呼叫端指定會員自己的、只回允許的類別，不要整包轉。
- **基本資料視窗：「我是 Amway 會員」預設打勾、可取消、加會員編號欄（杜杜龍 2026-12-03，推翻 2026-11-23「取消請到會員中心」的舊規則）**：①`profile-prompt.tsx` 的勾選列**一直顯示**（不再勾了就隱藏），預設打勾（`tick`＝已是會員，或還沒填過本名的新會員；已取消並存過的人不會又被預設打勾），隨時可改；取消＝非會員（依各課程權限設定），獎銜／系統／中心／上手白金／上手鑽石／會員編號全部隱藏、不用填、也不送。②儲存時勾選狀態和已存的不同就送 `setAmway: true|false`（`PUT /me/central-profile` → `centralSetAmway` → 中央 `PUT /v1/me/amway/enabled`，中央規定不二次確認）；取消時畫面用白話提醒「會員編號換回原本的那一組」。③**關閉規則**：有打勾＝欄位全填完並儲存才關得掉（關閉鈕停用、點外面或上一頁也只會標出沒填的欄位，`lockClose`／`tryClose`）；取消打勾可直接關閉。④**自動彈出條件（`profileGaps`）**：本名沒填一定彈出；沒勾 Amway＝非會員，**不再因為沒勾而彈出**；有勾但獎銜／系統／中心／上手白金／上手鑽石有空白才彈出。⑤**會員編號欄**：打勾後多一個「會員編號」輸入框，只顯示編號、不顯示國家；**畫面不顯示國碼、只能輸入數字**（系統產生的編號開頭的國碼會去掉：TW0569612 顯示 0569612；`displayNumber`）；儲存走 `changes` 的 `member_number`，伺服器 `centralWriteMemberNumber` 只改中央編號清單的**第一組**（其餘組別照舊），國家沿用原本第一組的國家（中央依會員註冊國家產生），沒有原本編號時才用 Cloudflare 的 `cf-ipcountry`（不保存、不寫日誌）；編號格式（英數與連字號、最多 20 字）與「每天最多改 3 次」由中央把關、錯誤原文顯示。⑥中央同步（`hglobal1985/id`，串接指令 2026-12-03.1，`INTEGRATED_VERSION` 已升）：取消勾選後會員編號回到**固定的那一組隨機編號**（`members.reserved_number_*`，打勾時記下、之後打勾又取消都回到同一組；改過編號又沒記錄的舊會員第一次取消時才產生並記下）；中央 migration 0038 一次性把所有正常會員設為已勾選（之後可自己取消，不會再強制）。測試：`tests/me-fresh.test.ts`。
- **基本資料視窗改版：「非 Amway 會員」勾勾（杜杜龍 2026-12-03，取代「我是 Amway 會員」勾選）**：①版面（`profile-prompt.tsx`）：最上面是手機推播列（不屬於 Amway 欄位，一直顯示）→ 同一張卡片第一列「真實姓名｜會員編號」（會員編號只有非「非 Amway」時才有）→ 「非 Amway 會員」勾勾與一行小字 → 上手白金｜上手鑽石、獎銜｜系統｜中心。②**預設不勾＝Amway 欄位直接顯示**；勾了＝非會員，**只剩真實姓名**，其餘（含會員編號）全部隱藏、不填、不送；隨時可改。內部仍是 `tick`（＝Amway 開啟），畫面勾勾顯示 `!tick`；API 不變（`setAmway`、中央 `PUT /v1/me/amway/enabled`）。③關閉規則、自動彈出條件、會員編號固定、國碼處理都不變（見上一條）。④中央會員頁面（`/my/edit`）同步改成同樣的「非 Amway 會員」勾勾，詳見中央串接指令 2026-12-03.2。
- **基本資料視窗小修（杜杜龍 2026-12-03，覆蓋前面幾條的對應部分）**：①**備註小字全部刪除**（勾勾下面的說明、取消時的提醒、關不掉時的紅字都不要）。②**不填寫也可以直接按「關閉」**（取消「有勾選就關不掉」；`tryClose` 只是 `onClose`；沒填完下次進來仍會依 `profileGaps` 自動彈出）。③超派模式（非 stack）的輸入框、下拉選單、關聯詞輸入字體縮成 **12，跟欄位名稱同大**（`CompactForm`、`Dropdown compact`）；至尊模式維持大字。
- **會員編號預設空白、必填（杜杜龍 2026-12-03，中央串接指令 2026-12-03.3）**：①中央 `GET /v1/me/profile` 的 `fields.member_number.customized`（true＝會員自己填過；false＝仍是系統隨機編號）。②`centralProfileView` 在 `customized === false` 時把 `memberNumber` 回成空字串（畫面留空、不預先填入隨機編號）；`customized` 為 true（或中央舊版沒有這欄）照常顯示、去掉國碼。③沒勾「非 Amway 會員」時會員編號必填：沒填不給儲存（橘框）；`profileGaps` 也把「編號還沒自己填過」算成 Amway 欄位沒填完，會自動彈出視窗（勾了「非 Amway 會員」就不彈；真實姓名沒填一律彈）。④勾了「非 Amway 會員」編號欄隱藏、不必填，沿用中央那組固定的隨機編號。測試：`tests/me-fresh.test.ts` 第 3 項。
- **基本資料視窗再修（杜杜龍 2026-12-03）**：①**自動彈出每次開啟 App 只彈一次**（`profile-gate.tsx` 的 `autoShown`）：以前每次切換到首頁或設定頁、或關閉時返回動作引起的畫面聚焦，都會把視窗又彈出來，造成「要按兩次關閉」「關掉還是進不了設定頁」；現在關掉就不再自動彈出，要補資料點上方個人名片手動開啟（至尊模式本來就只導一次）。②超派模式（`CompactForm`）每一列行高與間距全部縮緊：輸入框與下拉最小高 32、標籤列最小高 16、`Row` 內距 2、「無」與勾勾列高縮小；至尊模式維持寬鬆。
- **自動彈出恢復成「每次進首頁／設定頁都彈」（杜杜龍 2026-12-03，取代上一條的「每次開 App 只彈一次」）**：`profile-gate.tsx` 資料有缺時，每次聚焦首頁或設定頁都再彈出；但**剛關掉的 2 秒內不重彈**（`REOPEN_GUARD_MS`，關閉時瀏覽器上一頁動作會讓畫面又聚焦一次，若此時重彈就會「要按兩次關閉、進不了設定頁」）。彈出條件仍是 `profileGaps`（姓名沒填一律彈；沒勾「非 Amway 會員」且 Amway 欄位或會員編號沒填完才彈）。

- **基本資料視窗打字時收起按鈕（杜杜龍 2026-12-03，方案 A）**：上拉面板版的 `ProfilePrompt` 在輸入框取得焦點（網頁）或系統鍵盤開啟（手機，`useTyping`）時，收起「推播列、前往完整版會員中心、關閉／儲存」，把高度讓給表單；鍵盤收起（輸入框失焦）後自動回來。輸入框鍵盤右下角為「完成」（`returnKeyType="done"`），按下即收鍵盤再按儲存。至尊模式頁（inline）不套用。

- **關聯詞選單改成排在欄位正下方（杜杜龍 2026-12-03）**：基本資料的上手白金／上手鑽石關聯詞，不再用「浮在最上層、量位置」的選單（鍵盤收起、面板移動時位置會亂跑，還可能蓋住關閉鈕與底部分頁而擋住操作）；改成直接排在兩欄下方整列、跟著表單捲動，字體與欄位同為 12px（至尊模式維持大字）。

- **基本資料下拉選單統一 12px、行高緊密（杜杜龍 2026-12-03）**：獎銜／系統／中心的展開選項（`Dropdown compact`，在 `packages/ui/src/ui/dropdown.tsx`）字體 12px、每列最小高度 30；上手白金／上手鑽石的關聯詞選單排在各自欄位正下方、寬度與輸入欄位一樣寬，同為 12px、列高 30。至尊模式維持大字。

- **在設定頁關閉基本資料視窗要停在設定頁（杜杜龍 2026-12-03 回報）**：`useProfileGate` 自動彈出時延後 450ms（`OPEN_DELAY_MS`）且確認仍在該畫面才開。原因：面板開啟會多記一筆瀏覽紀錄，若在導覽套件更新網址前就記，關閉時退回那一筆會跳回上一個頁面（首頁）。已用瀏覽器實測：切到設定頁彈出、按關閉後網址仍是 `/me`。

## 【2026-12-06 已由 notices.md 取代】報名相關通知一律置頂（杜杜龍 2026-12-05，取代同日較早的「依報名狀態」版本）
- 「審核」分頁最上方的紅框置頂區（標題「報名與待處理的審核」）：**所有連到報名紀錄的通知一律置頂**——有新的報名待審核（含「該中心尚未設定窗口」）、報名已送出等待審核、學員回報了繳費方式、繳費確認完成課程已開通…（連結是 `/orders/<編號>` 或 `/admin/orders/<編號>`），不論已讀未讀、報名處理到哪一步。其他審核通知（獎銜申請結果等）仍是「還沒讀才置頂」。判斷在 `routes/my.ts` 的 `GET /notifications`（`orderNotice`）。
- **分享者與會員綁定、本人免審核、我的上台（杜杜龍 2026-12-06，方案二＋方案四）**：
  - 資料：migration 0162 `sharer_links`（`name_key`＝去空白轉小寫的名字為主鍵、綁一位 `member_sub`＋顯示名）。**以名字為單位，所有同名課程一起生效**；課程裡的分享者仍是打字的名字（`lessons.sharer`＋`extra_sharers`），沒有另建講師名冊（方案五日後再評估）。只存名字與會員編號，不存 Amway 資料。程式 `core/sharers.ts`（`nameKey`、`sharerIndex`、`sharerCourseIds`）、路由 `routes/sharers.ts`。
  - 綁定（只有超級管理員）：①手動＝編輯教材「分享者姓名」下方的「綁定會員」（`features/sharers/bind-row.tsx`、`bind-sheet.tsx`，搜尋沿用 `/admin/recipe-authors`）；②自動比對＝「我 › 管理 › 分享者與會員綁定」（`app/admin/sharers.tsx`）：`GET /admin/sharers/suggestions` 找姓名與會員暱稱／本名完全相同者，逐筆確認，只有一位候選的可一次全部確認；另有全部分享者清單、更換、解除。API：`GET /admin/sharers`、`POST /admin/sharers/link`、`POST /admin/sharers/unlink`。
  - **本人免審核看那門課全部教材**：`memberCourseState().sharer`（本人分享過的課程編號）併入 `lockStateOf`（解鎖與瀏覽範圍）與 `canWatch`；付費課程也免審核。
  - **「我的上台」**：`GET /my/success-path` 回本人分享過的課程（`listCourses` 結果再篩）；課程頁（超派模式、系列檢視、沒搜尋時）最上面 `features/courses/success-path.tsx`：金黃色欄＋皇冠，每門課各一張課程卡，**同系列不合併**；沒綁定就整條不出現。至尊模式：首頁最上面一張金黃色皇冠卡「我的上台」（`elder-zones.tsx` 的 `ELDER_SUCCESS_ZONE`，`elder-search.tsx` 讀同一支 API），點開列出他分享過的課程，同系列不合併。 【已改（杜杜龍 2026-12-10）：「算哪些教材」與「我」頁上台同一份判斷（`stageLessonSql`），只列已上架、非私密連結的課，見 me-page.md「上台格＝課程＋底下列上台的那幾堂」。】 【再改（杜杜龍 2026-12-10）：本人上台兩堂以上時，點課卡先彈上拉選單列出那幾堂，見 me-page.md「課程頁「我的上台」：上台兩堂以上彈上拉選單」。】
  - 新增任何「分享者」相關功能時，名字一律用 `nameKey` 比對；解除綁定後上述權限與欄位立即消失。

- **我的上台的畫面統一（杜杜龍 2026-12-06）**：標題列直接用課程頁其他專區同一個 `ZoneBand`（`success` ＝金黃色、`ui/crown-icon.tsx` 的實心皇冠，風格與其他專區的 Ionicons 一致，不再用 emoji）；至尊模式卡片也用 `CrownIcon`。課程卡點了**不彈上拉選單**，直接 `router.push` 進該門課頁面。自動比對建議**優先核對本名**：有本名相符的會員就只列他們，沒有才退而列暱稱相符的。

- **分享者本人看自己的課（杜杜龍 2026-12-06 補強）**：本人分享過的課「無視任何條件設定」——不看獎銜、瀏覽範圍、報名；`lockStateOf`、課程頁 `lockedAll`、`keepsAccess`、課程清單可見性、`enrollment` 都把 `state.sharer` 當成已開通（不再出現「報名課程」鈕）。「我的上台」專區右側數字＝課程數（不是教材數）；`/my/success-path` 每門課多回 `shareBlock`（他分享的第一堂所在區塊），點卡直接帶 `block` 進課程頁展開並捲到那一堂（至尊模式列表暫時仍進課程首頁）。

- **自動比對也查會員中心（杜杜龍 2026-12-06）**：`/admin/sharers/suggestions` 先用本站用過行動大學的會員（本名優先、暱稱其次）比對；沒找到的名字，再用登入者的會員中心權杖 `staffSearch` 依暱稱查（完全相同才列，一次最多 60 個名字、同時 10 個）。沒用過行動大學的會員也會出現在建議裡。

- **成功之路點卡跳到那一堂（杜杜龍 2026-12-06 補）**：超派模式課程頁的「清單」分頁區塊卡要有 `nativeID="blk-區塊編號"`（原本只有縮圖分頁有，所以不會捲）；至尊模式 `ElderCourse` 吃 `openBlock`（網址 `block`）預設展開並捲到該堂；至尊模式成功之路列點了帶 `block`。

- **成功之路跳進來的標記（杜杜龍 2026-12-06 選方案 3）**：【已改（杜杜龍 2026-12-05）：不框整個區塊，只標那一列，見下方「成功之路只標那一列」。】帶 `block` 進課程頁時，該堂區塊整列用金框（`SHARED_GOLD` #D9A21B 3px）＋外圈淡金光暈＋左側 8px 金條標出（超派清單分頁 `lesson-list.tsx`；至尊模式 `ElderCourse` 金框＋黃色標題列）。
- **成功之路只標那一列＋綁定與搜尋修正（杜杜龍 2026-12-05）**：
  - **只標那一列**：`GET /my/success-path` 每門課多回 `shareLesson`（他分享的第一堂的編號；`shareBlock` 仍是那一堂所在的區塊）。點卡網址＝`/course/編號?block=區塊&mark=那一堂`（`share-mark.tsx` 的 `successHref`，超派 `success-path.tsx` 與至尊 `elder-search.tsx` 共用）。課程頁 `useScrollToMark(mark, block)` 捲到那一列（放畫面中間），`markRow()` 只在那一列外面包金框（方案 3 的金框＋光暈＋左側金條，`SHARED_GOLD`），**不再框整個區塊**；區塊仍自動展開。超派的 `ChapterList`／`FullVersionList`（`markLesson`）與至尊 `ElderCourse`（`markLesson`）都用同一份，不可另寫。
  - **綁定後立刻顯示「已綁定」**：`GET /admin/sharers` 也列出「已綁定、但教材還沒存這個名字」的分享者（0 門課、0 堂），`SharerBindRow` 綁定成功後先把結果記在畫面上（`onDone(member)`），不用儲存重進。
  - **姓名關聯詞**：`GET /admin/sharer-names` 改用 `core/sharers.ts` 的 `sharerNameHints`：第 1 位分享者（含主題教材）、「其他分享者」、主講人、已綁定的分享者名字都會出現，已綁定的排最前。
  - **綁定會員的搜尋先本名再暱稱**：`GET /admin/recipe-authors`（綁定會員與更換食譜上傳者共用）結果用 `rankMemberHits` 排序：本名完全相同 → 本名包含 → 暱稱完全相同 → 暱稱包含；本站會員的本名比對範圍擴大到最近 2000 位。**限制**：會員中心的搜尋只比對暱稱、不比對本名，所以「還沒用過行動大學」的會員只能用暱稱找到；要能用本名找所有會員，得請中央會員系統新增本名搜尋（要動中央，先問杜杜龍）。
- **審核人員看報名一律顯示本名（杜杜龍 2026-12-06 回報「邀請制申請的審核頁、待辦卡只有暱稱」）**：付費報名在報名當下存本名快照（`orders.legal_name`）；免費課程、指定邀請制申請、邀請碼加入、舊資料沒有快照，改由 `withLegalNames`（`core/orders.ts`）用報名人的 `member_sub` 即時向會員中心讀 `legal_name`（`lookupLegalNames`，一次最多 100 位、最多 1000 位，只放記憶體 10 分鐘，**不寫資料庫、不寫日誌**），顯示成 `applicantLabel(本名, 暱稱)`＝「本名（暱稱）」。套用在：通知 › 待辦（`GET /my/tasks` 的 reviews）、審核清單（`GET /admin/orders`）、審核明細（`GET /orders/:id`，**只有審核人員看別人的報名才查**，本人看自己的不查；看到本名就照舊寫 `order.view_legal_name` 查看紀錄，只記誰看哪一筆）、匯出審核 CSV。讀不到（中央「平台設定」沒勾 `legal_name`、會員沒填、中央失敗）就只顯示暱稱。同時：**免費的審核（金額 0）標題與按鈕改成「通過申請」「通過申請，開通課程」，不顯示「VIP 免繳費」**（`app/admin/orders/[id].tsx`）。測試：`tests/invite-only.test.ts` 最後一個案例。

- **已綁定分享者自動顯示中央獎銜與頭銜（杜杜龍 2026-12-06）**：分享者已綁定會員（`sharer_links`）、而教材沒有手動指定獎銜／職稱時，前台教材清單自動顯示該會員中央資料的獎銜（`rank_label`）與頭銜（`job_title` 第一個標籤）；**有手動輸入的永遠優先**（同一人不同年份的教材獎銜職稱可能不同）。邏輯在 `core/sharers.ts` 的 `autoSharerInfo`（會員資料只放記憶體 10 分鐘快取、不寫資料庫，中央讀取走 `lookupSharerRank`／`lookupSharerTitle`）。課程詳情（`course-admin.ts`）只多回 `autoRankName`／`autoTitle`，**不改原欄位**，前台顯示用 `手動 || 自動`、編輯面板仍只看手動值（不會把自動值存回教材）；單元／清單列表（`/search-index`、`/center-materials`）直接把自動值填進 `sharerRankName`／`sharerTitle`。**需要杜杜龍在中央「平台設定」替這款 App 勾選 `job_title`（頭銜）與 `rank`**；沒勾或讀不到就維持原本顯示。只處理主分享者，「其他分享者」不套用。

## 會員個人頁與分享者統計（杜杜龍 2026-12-06）
- 課程清單裡點「分享者姓名」→ 姓名旁冒出「👁 認識他」小膠囊（3 秒自動收起，點範圍已放大）→ 再點才進 `/people`（`app/people.tsx`，元件 `SharerLine` 在 `compact-row.tsx`）。**不可點姓名就直接跳頁。**
- 個人頁 API：`GET /people?sub=…` 或 `?name=…`（需登入，`routes/sharers.ts`）。分類標籤只有「分享者」「學員」兩個；沒有分享者紀錄就兩個標籤都隱藏、只顯示學員內容。學員＝學習中／已完成課程、成就、未隱藏的留言（只列呼叫者看得到的課程）。
- 後台「分享者統計」（2026-12-07 更名「分享者與會員綁定」，見本檔最下方）＝`app/admin/sharers.tsx`（統計方塊、教材最多／未綁定篩選、最近日期、個人頁、綁定）；`GET /admin/sharers` 回 `lastDate`。
- **「分享者與會員綁定」頁的搜尋（杜杜龍 2026-12-07）**：分類標籤下方一個搜尋框，打一個字就在框下方自動顯示關聯詞（共用 `features/admin/suggest-input.tsx` 的 `SuggestField`＋`SuggestList`，不可另做），比對分享者名字、綁定會員的名字、短網址代碼（不分大小寫、忽略空白），點關聯詞填入；清單跟著篩選，和「教材最多／未綁定／已綁定」一起作用。資料已在畫面上，不另外查伺服器。
- 會員編號網址（串接指令 2026-12-06.1、檢查清單 51，`INTEGRATED_VERSION` 已升）：`/<國碼二碼><編號>`（如 `/TW9475831`）→ 問中央 `members/resolve-code`（`resolvePublicCode`）→ 個人頁；查不到（404）才當一般短網址。夫妻共用編號回兩位，頁面列出讓人選。會員→代碼用 `lookupPublicCodes`（`members/lookup` 的 `public_code`），後台卡片與個人頁顯示並可分享。編號／代碼只放記憶體 ≤10 分鐘、不寫資料庫與日誌。
  - **舊代碼永久轉址（串接指令 2026-12-09.5、檢查清單 57）**：會員改了國碼或會員編號後，中央對舊代碼回 `moved: true`（`resolvePublicCodeInfo`）。網頁：`worker.ts` 在送出頁面前檢查 `/<代碼>`、`/<代碼>/line`，是舊代碼就 **308 永久轉址**到目前代碼（`movedCodeTarget`＝`lookupPublicCodes` 讀目前代碼；夫妻兩位新代碼相同才轉）；App 內：`/people` 回的 `code` 就是目前代碼，畫面網址自動換成新代碼。不保存新舊代碼對照（只放記憶體 ≤10 分鐘）；沒有 moved 照原樣顯示；404 照舊當查不到。中央 2026-12-08 起才記錄舊代碼，更早的變更沒有紀錄。
- **呼叫中央的效率規則（串接指令 2026-12-09.5，中央健康檢查建議，以後新功能也要照做）**：
  - **members/lookup 一律整批**：清單畫面要查多位會員的獎銜／頭銜／頭像時，先 `prefetchMemberFields(secret, subs, ["rank","job_title","avatar"])` 一次查完（每次最多 100 位、超過自動分批），再照舊呼叫 `lookupSharerRank`／`lookupSharerTitle`／`lookupAvatar`（直接用 10 分鐘記憶體快取）。不可在迴圈裡一位打一次。只要獎銜與加入日期時用 `lookupRankJoin(secret, subs)`（杜杜龍 2026-12-25）：一次問完、直接回結果；結果裡沒有 `rank` 或 `joinDate` 那一項＝會員中心這次沒有回答（不可以當成沒有獎銜、年資 0），也不會改成一位一位去問；儲存櫃容量、訂閱者名單、Line雲端頻道動態牆都用它。 **讀 `members/lookup` 的回答一律用 `membersOf(res)`**（2026-12-25）：回 `null`＝內容讀到一半斷線，和「沒有回答」一樣處理，不可以當成「沒有這位會員」存進 10 分鐘的記憶體。
  - **服務 Token 重複使用**：`packages/server-shared/src/central-service.ts` 的 `token()` 用到快過期（剩 30 秒）才換，同時很多查詢在等時共用同一次換發。
  - **先看職務再呼叫**：`eligibility/reviews` 只在 session.roles 含超級管理員／秘書／審核員／**會長**時呼叫（`mayReview`；杜杜龍 2026-12-07：會長要自動可以審核自己中心的申請，已請中央同步開放）；`eligibility/staff`（查人、指派、職務入口）只在含超級管理員時呼叫（`mayManageStaff`，`central-staff.ts`）。一般會員不再每開畫面就被中央拒絕一次。
- （書櫃已於 2026-12-15 永久移除，`/<編號>` 一律是會員個人頁。）「臨時隨機編號」尚未做（中央沒有編號的會員查不到）。
- **（已移除：我的書櫃 2026-12-15 永久刪除）書櫃網址改版（杜杜龍 2026-12-06）**：書櫃不再有獨立的 `/<編號>` 網址，改為 `/<編號>/bookcase`（`app/[slug]/[name].tsx` 認 `bookcase`；清單網址名稱不可取 `bookcase`）；`/<編號>` 一律是會員個人頁，個人頁上方有「📚 他的書櫃」入口（會員有書櫃才顯示）。個人頁標籤：分享者、學員、播放清單（該會員建立的清單，點進 `/<編號>/<清單網址>`）；只有一類內容就不顯示標籤列。
- **分享者臨時網址**：沒有會員編號可用時（未綁定、或中央沒給編號）用 `speaker＋隨機數字`（2 位數起跳，某位數用掉一半就多一位；舊 7 位數編號 2026-12-07 永久撤銷、不轉址；`sharer_codes` 表，一個名字一組、永不改變）；綁定會員後舊網址保留、點開改看會員，主要網址改用會員編號網址。
- 個人頁（杜杜龍 2026-12-06 定版）：標籤四類「分享者、學員、播放清單、成就」（學員＝學習中／已完成課程＋留言），只有一類時隱藏標籤列；網址列用 showUrlAlias 換成會員編號或 speaker 網址，不留 /people?name=…；分享者教材含章節與有影片的教材。
- 個人頁：上方用共用 `MemberHeader`（和首頁同一組元件，獎銜／獎章／動畫全站統一）、`PageHeader`（邀請）；「播放清單」標籤一律顯示（沒有就顯示「還沒有播放清單」）；點成就圖示用 `BottomSheet` 顯示完成條件（`conditionText`）。個人頁沒有「加入清單」（清單種類沒有「人」）。
- 個人頁「分享者」標籤點教材：一律走 `share-mark.tsx` 的 `successHref`（和「我的上台」同一組模組：展開所在區塊、捲到那一列、金色高光）；之後改高光外觀只改 share-mark.tsx，兩邊一起變。`GET /people` 的每堂教材附 `block`（所在區塊編號）。
- 個人頁列表一律走 `features/people/people-rows.tsx`（PersonLessonRow／PersonCourseRow／PersonListRow：教材列長相、右側加入清單＋分享；教材左側播放圖示、課程用封面、播放清單用用戶自訂封面）；學習中不顯示幾分之幾。個人頁可「加入我的最愛」：清單項目種類新增 `person`（migration 0170；ref＝網址代碼、ref2＝加入當下的名字，點開走 `/<代碼>`）。
- 個人頁再調整（杜杜龍 2026-12-06）：標籤強制同一列「分享者、學習、清單、留言、成就」；不顯示網址與教材／門課統計；分享者教材與學習課程一律顯示縮圖（`RowThumb`：封面或預設圖），不用播放圖示；網址代碼→人的對照存記憶體（`people-codes.ts`），上一頁回到 /<代碼> 時不再重查中央。
- 個人頁不顯示職稱（杜杜龍 2026-12-06）。
- 非會員（沒有綁定會員）的分享者頁：不顯示標籤列與「清單」，只列他的所有教材（杜杜龍 2026-12-06）。
- 非會員分享者頁也不顯示頭像與名字（名字只在上方工具列標題；杜杜龍 2026-12-06）。
- 個人頁頭像：先用本站存的（登入過行動大學的會員），沒有就向中央讀公開頭像（`lookupAvatar`，需杜杜龍在中央平台設定勾 avatar；只放記憶體 10 分鐘）。
- **會員一列＝本名＋頭像＋中心（杜杜龍 2026-12-06，所有會員相關頁面）**：用 `features/people/person-line.tsx` 的 `PersonLine`；伺服器用 `enrichPeople`（`routes/orders.ts`）即時向中央補本名（legal_name）、中心（education_center）、頭像（avatar），不保存；讀不到的項目略過。已套用：會員職務指派（三個分頁）。新增任何「選會員／列會員」的畫面都要用同一組。
- 職務指派的姓名搜尋 1 個字也可以：中央要 2 字以上，所以 1 個字時先在「有職務的人」裡比對；要搜全部會員需中央放寬（`docs/central-request-staff-search-1char.md`）。
- 個人頁頭像已確認可從中央讀到（2026-12-06），除錯訊息已移除。
- 「我的回憶」更名「我的上台」；個人頁標籤「分享者」更名「上台」（杜杜龍 2026-12-06）。
- 個人頁 `/people` 沒帶任何參數（導覽弄丟參數）時直接導回 `/courses`，不顯示「暫時無法載入」（杜杜龍 2026-12-06 回報：通知頁→課程分頁掉進空白個人頁）。
- 短網址保留字新增 `people`（個人頁的內部頁面名稱；`bookcase` 隨書櫃 2026-12-15 移除；杜杜龍 2026-12-06）。

## 會員職務指派頁：隨打即搜、名片詳細資料（杜杜龍 2026-12-06）
- 搜尋姓名不用按鈕，停手 0.4 秒自動查；1 個字也要有結果（後端 `GET /staff-roles?q=一個字` 逐一到各中心名單找，再合併有職務的人與本名比對）。
- 每列：點名片→「會員資料」面板（`GET /staff-roles/member/:id`，本名、中心、獎銜、職稱，即時讀、不保存）；右側兩顆圖示＝修改職務、前往個人頁（`/people?sub=`）。
- 修改資料（串接指令 2026-12-07.1/.2）：`PUT /staff-roles/member/:id` 轉送中央 `PUT /v1/eligibility/members/{id}/profile`（本人 Token；rank、job_title、education_system、education_center）。誰能改全由中央判斷，前端不自己猜，只顯示 403「沒有權限」；422 依 details.reason 顯示中文。單字搜尋已改成直接問中央（q 1～30 字）。`INTEGRATED_VERSION` ＝ 2026-12-07.2。
- 「本名＋頭像＋中心」已套用到：職務指派頁、綁定會員面板、分享者姓名的關聯詞、通知頁審核卡（`PersonLine`；審核卡頭像由 `withLegalNames` 補 `memberAvatar`，即時讀不保存）。新增會員清單一律用 `PersonLine`。

## 頭像資訊卡、更換大頭照、加入日期（杜杜龍 2026-12-07；串接指令 2026-12-07.3）
- **頭像資訊卡（全站共用 `features/member-header.tsx` 的 `MemberHeader`，首頁、「我」、至尊模式頁、別人的個人頁、公開清單的分享者都用它）**：頭像在左；右邊第一行「名字＋獎銜」、第二行「**年資・會員編號・中心**」（例：`11年・0569612・新竹中心`）；獎章在最右邊。要改外觀只改這個檔案。
  - 年資＝用中央的**加入日期**（`join_date`）推算到今天（台灣時間）滿幾年，格式「xx年」；未滿 1 年顯示「未滿1年」；沒填就不顯示（`seniorityText`）。
  - 第二行**強制一行**（杜杜龍 2026-12-07 回報中心被切成「新竹中...」）：分隔點用半形「･」、前後不留空，字距縮緊（`letterSpacing -0.2`）；放不下先縮小字（最小 0.8 倍），還放不下就把中心縮成**前四個字＋「…」**，字再依寬度縮小（網頁不支援自動縮字，`member-header.tsx` 依寬度自己算，已扣掉平板／至尊字體倍數）。
  - 會員編號**一律不顯示國碼**、多組只顯示**第一組**；非 Amway 會員、或編號還是系統隨機產生的（`customized=false`）不顯示。中心＝中央已核准的中心。沒有的項目就略過，全部沒有就不顯示第二行（`memberInfoLine`）。
  - 本人：`GET /me` 的 `member.memberNo`／`joinDate`（`centralCardInfo`，來源是已快取的 `/v1/me/profile`、`/v1/me/amway`，只回給本人、不存資料庫）。別人（個人頁 `/people` 的 `card`、公開清單 `/my-lists/view/...` 的 `card`）：`lookupMemberCard`＝加入日期（members/lookup `join_date`，單獨一次查詢，沒勾就只是不顯示年資）＋公開網址代碼去掉國碼＋中心，只放記憶體 10 分鐘、不保存；**公開清單只給登入的會員看**（訪客看不到編號與中心）。
  - **要讀別人的加入日期，杜杜龍要先在中央「平台設定」替行動大學勾選 `join_date`**（還有 `public_code`、`education_center`）；沒勾就不顯示那一項。
- **更換大頭照**：本人的資訊卡（`MemberHeader editAvatar`：首頁、「我」、至尊模式頁）點**頭像**＝更換大頭照；點名字那一塊仍是開啟會員資料編輯。
  - 還沒在行動大學成功換過的人，頭像**左下角**有綠色相機小圖示（杜杜龍 2026-12-18 從右下角對調到左下角；右下角永遠留給等級泡泡，見 cards-zones.md）；成功換過一次（`member_profiles.avatar_set_at`，migration 0172；`GET /me` 的 `avatarChanged`）就不再顯示，**功能照常、可無限次更換**。
  - 面板（`features/avatar/avatar-sheet.web.tsx`，`avatar-part.tsx` 用到才下載）：「拍照」（`capture` 直接開相機）、「從相簿選擇」、「改回 Google 大頭照」→ 裁切（沿用封面的 `EdmCropper`，鎖 1:1；拖框移動、拖四角／雙指縮放／－＋鈕；下方圓形預覽）→ 儲存。選照片與裁切是**同一個 `EditSheet`**（不可關掉再開新面板，否則瀏覽器上一頁攔不到）；裁切中按取消、上一頁、手機返回手勢都會先問「放棄？」。
  - 照片在手機上裁好、縮成 **256×256 JPEG、不超過 128 KB**（畫質 0.9 起逐步降）才送出：`POST /api/v2/me/avatar`（原始位元組）→ 伺服器檢查大小與 JPEG 開頭後，用會員本人的 Token 轉給中央 `POST /v1/me/profile/avatar`；改回 Google＝`POST /api/v2/me/avatar/google` → 中央 `/v1/me/profile/avatar/google`。照片**不存在行動大學**，只更新 `member_profiles.avatar`（中央給的新網址，每次不同不會吃到舊快取）與清單擁有者頭像。iOS／Android App 目前只顯示「請用手機瀏覽器更換」。
- **加入日期欄位（串接指令 2026-12-07.3，檢查清單第 53 項）**：Amway 欄位 `join_date`（type `"date"`，值 `"YYYY-MM-DD"`，不審核、預設不公開）。會員資料表單（`ProfilePrompt`，上拉面板與至尊模式頁同一份）在 Amway 欄位最下面加一列「加入日期」：**年、月、日三個分開的下拉**（年 1900～今年、月份顯示「數字＋英文縮寫」如 `3 Mar`、日依月份天數），三個都選齊才能儲存（只選一部分會提示「年、月、日要選齊」）、全空＝清空、不能是未來日期。讀 `GET /v1/me/amway` 的 `fields.join_date`、寫 `PUT /v1/me/amway/fields/join_date`（經 `PUT /api/v2/me/central-profile` 的 `join_date`）；中央回 422 顯示白話「加入日期不正確…」。格式不對或以後出現沒見過的欄位型別一律當空白，不讓畫面壞掉。
- `central.ts` 的 `INTEGRATED_VERSION` 已改為 `2026-12-07.3`。
- **會後會小組＋三欄會員名字建議（串接指令 2026-12-08.1，三、5 與檢查清單第 54 項；杜杜龍 2026-12-08）**：
  - Amway 欄位新增「會後會小組」`after_meeting_group`（規則同上手白金：不審核、存名字文字、選填，不列入 `missing`／自動彈出）。會員資料表單（`ProfilePrompt`）排在上手白金／上手鑽石那一列的下一列、整列寬。後端 `central-profile.ts`、`routes/my.ts`（寫入欄位與 `/me/vocab` 的 pool）、`contract/media-misc.ts` 都已加。
  - 上手白金、上手鑽石、會後會小組三欄**點進去就打開清單**（`useSuggestions(..., openOnFocus = true)`：q 空白也查，最多 100 筆）；中央 `GET /v1/vocab/suggestions?pool=…` 先回已註冊、獎銜已審核且達門檻的會員名字（白金以上／鑽石以上），再接關聯詞；可直接點名字，也可自己輸入。上手白金與會後會小組另外合併 `upline_diamond` 的建議（鑽石以上也是白金以上）。**名單只顯示、不存進行動大學。**
  - 管理員後台「關聯詞」頁的「會後會小組」在中央（`src/vocab/terms.ts` 已含），行動大學不另做。
  - 獎銜／系統／中心那一列的欄位標籤固定高度（一般 24、小字版 20）＋標籤字行高固定，三欄的輸入框才會對齊。
  - `central.ts` 的 `INTEGRATED_VERSION` 已改為 `2026-12-08.1`。
- **會後會小組白金領導人：必填、預設同上手白金、「無／不固定」勾選（杜杜龍 2026-12-08，取代上一條的「選填」）**：
  - 畫面名稱改為「會後會小組白金領導人」（欄位代碼仍是 `after_meeting_group`；中央的欄位名稱要由中央改，指令草稿在 `docs/central-request-after-meeting-group.md`）。
  - **必填**：`profile-prompt.tsx` 的 `missing`／`formComplete`，與後端 `central-member.ts` 的自動彈出檢查（中央有這個欄位才檢查）。
  - **預設＝上手白金**：資料載入時若還沒填（或跟上手白金一樣），就自動帶入上手白金，且打上手白金時即時同步過去（`amgFollow`）；會員一旦自己打字、點選名字或勾選，就不再跟著變。
  - **「無」「不固定」兩個專用勾選**（`AMG_TERMS`，`NoneBox text=`）：勾了存的就是這兩個字、輸入框變灰不能打；取消勾選＝回到跟著上手白金。建議清單會濾掉這兩個字。
  - 寫入照舊走會員本人 Token `PUT /v1/me/amway/fields/after_meeting_group`（中央 API 已開放寫入與修改）。
- **串接指令 2026-12-08.2 已對齊（會後會小組白金領導人，第 55 項；`INTEGRATED_VERSION`＝`2026-12-08.2`）**：①欄位名稱一律用中央 field-definitions 的 label（後端 `centralProfileView` 回 `amgLabel`，讀不到才用「會後會小組白金領導人」）；②必填（中央 `missing` 也含它，後端自動彈出檢查已加）；③「無」「不固定」互斥勾選：勾了輸入框停用並**清空顯示**，值送文字「無」「不固定」；取消勾選回到預設（上手白金）；④只有**從來沒存過值**才自動帶入上手白金並即時同步；會員手動改成和上手白金不一樣就不再同步；同步的值是未儲存的變更，和其他欄位一起按儲存。
- **會員資料協助窗口（杜杜龍 2026-12-08 決定；中央第一階段已於 2026-12-09.1 完成，行動大學第二階段見下方「會員資料協助窗口」一節）**：中心審核員自動是自己中心會員的窗口；超級管理員（只有杜杜龍）可依中心、上手鑽石、上手白金、會後會小組白金領導人或個別會員指定窗口。窗口可代改獎銜、系統、中心、上手白金、上手鑽石、會後會小組白金領導人、加入日期、職稱，**代改一律直接通過、不再審核**；不可改本名、會員編號、聯絡資料。權限與資料全在中央（行動大學不另存權限表）；名稱叫「協助窗口」，不要和行動大學既有的「報名審核群組」混淆。給中央的指令在 `docs/central-request-member-assist.md`（已請杜杜龍貼給中央 AI）；中央完成、串接指令更新後，行動大學再做「設定 › 協助窗口管理」與「我負責的會員」兩頁。

## 會員資料協助窗口（杜杜龍 2026-12-08；串接指令 2026-12-09.1，三、17、檢查清單第 56 項；`INTEGRATED_VERSION`＝`2026-12-09.1`）
- **後端** `central-assist.ts`（轉接、欄位轉換）＋`routes/assist.ts`：`GET /assist/me`、`GET /assist/members`（q、order、cursor、scope_type＋scope_value，每頁 30）、`GET｜PUT /assist/member/:id`（八個欄位：獎銜、系統、中心、上手白金、上手鑽石、會後會小組白金領導人、加入日期、職稱；只送有改的）、超級管理員用的 `GET /assist/groups`、`PUT /assist/groups/alias`（merge／split）、`GET /assist/helpers`、`PUT /assist/helpers/:id`（整份取代，空陣列＝移除）。全部用本人 Token 轉給中央，**任何非 200 當沒有權限**；名單、搜尋字、範圍不保存、不寫日誌（中央已稽核）。測試 `tests/assist.test.ts`。
- **我負責的會員**（`app/admin/assist-members.tsx`，設定頁「管理」區，`/assist/me` 回 isHelper 才顯示；**杜杜龍 2026-12-07 選 D 款表格**）：
  - 後端 `GET /assist/members/all`（**不設上限**，杜杜龍 2026-12-07：會員至少 1000 位以上。中央每頁最多 50 位，伺服器每次讀 20 頁＝1000 位就先回傳，`next` 有值時畫面帶 `cursor` 接著讀到讀完，讀到的先顯示並提示「已讀取 N 位，還在繼續讀取」；同時回獎銜階梯 `rankOptions`）一次讀完，畫面才能依任一欄排序、篩選。
  - 表格 `features/assist/assist-table.tsx`：欄位＝姓名、中心（簡稱）、獎銜、年資（由加入日期算）、白金（上手白金）、鑽石（上手鑽石）、會後會（會後會小組白金領導人）、職務（審核員、會長…）；**不放欄名說明那一行、也不放頁首說明小字**（杜杜龍 2026-12-07 拿掉）。**字級依表格寬度自動算、整張表一定塞進螢幕寬度不可左右捲動（不跟手機字體放大）**；每欄最寬三個中文字，超過顯示前兩字＋「…」；**姓名、中心、獎銜例外**：字多時自動縮小字級（多小都可以，最小 5）、最多三行塞進格子、不截斷；**白金、鑽石、會後會的夫妻二人**（用 &、＆、、、/、+、逗號分開）**強制分兩行、一行一人**，字多就縮小（最小 5）讓每行放得下；只有一人的照一般規則；**所有列一樣高，不可因內容改列高**。點欄位標題排序（第一次遞增、再點遞減，空白一律排最後；獎銜依中央階梯順序），「清除排序」回到最新加入在上。
  - 版面由上而下：搜尋框＋右邊「共 N 位」（排序中下方顯示「清除排序」）→ **五個篩選鈕強制同一列**，名稱＝中心、白金、鑽石、會後會、獎銜（篩選中變深綠底）；有篩選時下方一行列出條件＋「清除篩選」→ 表格。篩選內容：獎銜可「只看這個／這個以上」；選項與人數從目前名單算。**年資篩選已拿掉（杜杜龍 2026-12-07：沒有這個需求，不要加回來）**；年資欄位與點標題排序保留。
  - **職務欄**：中央 2026-12-09.3 起在 `assist/members` 與 `members/{id}/profile` 每位會員帶 `roles`（[{role,label,assignable}]，含超級管理員、總部秘書等全部職務）；`toAssistMember` 只取 label（也接受字串陣列）。`INTEGRATED_VERSION`＝`2026-12-09.3`。
  - 點一列直接開「協助修改」＝`AssistEditSheet`（`features/assist/assist-edit.tsx`；**C 款兩欄，杜杜龍 2026-12-07 指定整個面板一頁塞完、不可上下捲動，要靠排版與間距、不可只靠縮小字**）：欄位名稱放在框內左上角（不另佔一行），框高 54、框距 8；上方會員卡只有一行（頭像、姓名＋暱稱、「個人頁 ›」；杜杜龍 2026-12-07 拿掉灰色說明小字）；**點姓名就能直接改本名（legal_name），暱稱不能改**；排列（杜杜龍 2026-12-07）＝左欄 職稱、獎銜、系統、中心，右欄 上手白金、上手鑽石、會後會白金小組（佔兩格高，「無／不固定」在框內第二行），最下面加入日期 年｜月｜日。**「職稱」就是中央的 job_title（中央畫面叫「頭銜」，杜杜龍指定這裡叫職稱）**，輸入時顯示中央關聯詞（pool=job_title），多個用頓號分開，關聯詞只查最後一個。**系統也有關聯詞（pool=education_system）。關聯詞清單一律浮在上層、寬度跟該欄位一樣**（會後會白金小組靠近底部，往上展開；杜杜龍 2026-12-07），不推擠下方欄位。本名（legal_name）自串接指令 2026-12-09.4 起中央開放代改（九個欄位），和其他欄位同一次 PUT 送出；只轉送、不保存、不寫日誌。「個人頁 ›」要先關面板再前往（`afterSheetClose`，否則面板退掉瀏覽紀錄時會把新頁退回去，看起來沒反應）。名字建議清單只在打字時暫時展開在該排下方。已驗證 390×667 與 390×760 都不用捲動。新增欄位時要維持「一頁塞完」，塞不下先跟杜杜龍討論。代改直接生效、不用再審核，中央會通知會員。
- **協助窗口管理**（`app/admin/assist.tsx`，只有超級管理員）：「窗口」分頁＝所有被指定的窗口與範圍、新增窗口（選會員）、修改範圍；**拿掉範圍或移除窗口要輸入 ok**。「群組」分頁＝四種群組（依人數）、勾兩組以上「合併」（可選留下的名字或自己輸入；被併的組連同它的其他寫法一起併）、「其他寫法」按 ✕ 拆開、每組右邊＝替這組指定窗口。中心範圍一律從中央中心清單選。中心審核員自動負責自己的中心，不在這裡設定。
- **會員職務指派的「搜尋姓名」**（串接指令 2026-12-08.3）：沒打字＝`scope=all` 全部會員，依加入時間（最新／最早切換），每頁 30、按「載入更多」；打字＝搜尋（同樣可分頁）。每列顯示加入日期。
- 隱私同意文字**不加**「你的資料可能由所屬中心或群組的協助窗口查看與協助修改」（杜杜龍 2026-12-09 決定：不需要），不要再提。

- **「分享者與會員綁定」設定頁（杜杜龍 2026-12-07，原「上台者統計」更名）**：`app/admin/sharers.tsx`（設定 › 分享者與會員綁定）。
  - 分類標籤只有「教材最多（全部、依教材數排序）／未綁定／已綁定」，**沒有「全部」**；畫面文字一律說「分享者」，不再用「上台者」。
  - 每位分享者：左邊圓形人物封面照（點照片＝上傳／挑選／裁切，見 covers-media.md「分享者正式人物封面照」）、名字、綁定狀態；短網址一行＋右邊 44px 圓形**分享圖示按鈕**（`ShareIcon`＋`shareLink`，已拿掉「點一下分享／複製」文字）。
  - **臨時網址永遠能轉址**：`/speaker<數字>` 一個名字永遠同一組、綁定後仍保留（頁面顯示「舊網址 … 也永遠有效」）。教材的分享者姓名改名（主分享者與同位置的其他分享者）時，`updateLesson` 會寫 `sharer_key_moves`（migration 0180，舊名字鍵→新名字鍵，只存名字鍵）；開舊臨時網址而舊名字已沒有教材也沒綁定時，`/people` 用 `followMoves` 沿紀錄轉到最新的名字（最多 10 次、防繞圈）。舊名字之後又被用回來，就回到舊名字本身。
  - **直接改分享者名字（杜杜龍 2026-12-08）**：名字旁的鉛筆＝`SharerRenameSheet`（`EditSheet`），只有超級管理員；API `POST /admin/sharers/rename {from,to}`（`routes/sharers.ts`）一次改：所有教材的分享者（主分享者＋`extra_sharers`）、相簿「人物」（`sharer_photos` 名字鍵與名字）、會員綁定（`sharer_links` 跟著搬）、短網址代碼（`sharer_codes` 搬到新名字）並寫 `sharer_key_moves`（舊臨時網址繼續有效）、稽核 `sharer.rename`。新名字若已是另一位分享者＝合併成同一人（前端先 `confirmAsk`）；兩邊綁定不同會員時回 409 `sharer_conflict` 不合併。**綁定會員後名字只能由超級管理員在這裡改，會員本人不能改**（會員端沒有任何改分享者名字的入口，之後也不可加）。測試 `tests/sharer-rename.test.ts`。
  - **會員編號網址（/TW…）**：App 依規定不能保存會員編號（中央：只放記憶體、最多 10 分鐘），所以只要會員中心還認得這個編號就永遠可以開；會員更換編號後舊編號要繼續轉址，需要會員中心提供「舊編號別名」（要改中央，先問杜杜龍）。
- **課程頁「人物」（杜杜龍 2026-12-07）**：課程頁第一列按鈕組「全部｜列表｜**人物**｜分類（｜中心）」，人物在列表右邊（`view-toggle.tsx`，`CourseViewMode` 多了 `people`；記住上次模式也記得人物；搜尋照全站規則自動切到單元、關掉回到人物；選分類／品牌一樣切到單元）。
  - 畫面 `features/courses/people-grid.tsx`：**版面和「列表」一致（杜杜龍 2026-12-07）**——一人一列，用列表同一份窄列樣式（`chapter-list.tsx` 的 `styles`）、一頁 20 位、同一個分頁元件（`features/courses/list-pager.tsx` 的 `usePaged`＋`ListPager`，列表與人物共用，不可另做）。每列：左邊圓形人物封面照（高 54，和列表縮圖同高；`features/sharers/person-avatar.tsx` 的 `PersonAvatar`，與設定頁共用）；右邊第一行「**名字 獎銜**」、第二行「**職稱 中心 年資**」（年資＝已綁定會員的加入日期，`prefetchMemberFields` 的 join_date 一次整批查）、右下「N 堂」膠囊（**不顯示幾門課**，杜杜龍 2026-12-07）；**順序隨機**：每次點「人物」（含已在人物時原地再點一次，和「列表」同一規則）或回到課程頁都重新洗牌（同一次瀏覽中換頁不跳動）。**寰宇創辦人一定在第一個畫面（杜杜龍 2026-12-13）**：每次洗牌後把創辦人（後端 `/people/list` 依 `founderSubs` 標 `founder: true`，目前是王儷凱）放進前 6 位裡的隨機位置，手機不用往下滑就看得到、位置每次不同（`shuffledWithFounder`）。點一列 → `/people?name=`（「認識他」，已綁定會員自動顯示會員資料）。需登入（未登入顯示 `GuestGate`）。
  - 後端 `GET /people/list`（`routes/sharers.ts`）：只算看的人看得到的課程（已上架、瀏覽範圍內，和「認識他」同一套），一堂都看不到的分享者不列出。獎銜／職稱：已綁定用會員中心目前的資料（`autoSharerInfo`，這裡上限 100 位），沒有才用教材上最近一筆手動填的；沒綁定用教材上最近一筆手動填的。中心只有已綁定會員有（`lookupCenterLabels`，只放記憶體）。照片：正式人物照 → 最近一堂音檔封面 → 已綁定會員頭像。
  - 「認識他」頁：沒綁定會員的分享者也顯示頁首（人物封面照、教材上最近一筆手動獎銜），有職稱另顯示「職稱：…」一行；沒有會員頭像時用人物封面照。

- **獎銜表跟著中央同步（串接指令 2026-12-09.6、檢查清單 58：全球獎銜，33 階 → 43 階）**：本站的 `ranks` 表只是中央的副本（課程「最低獎銜」下拉、手動獎銜名稱、排序用）。會員開 App（`GET /me`）讀到中央 field-definitions 的 rank 選項後，`syncRanks`（`core/base.ts`）和本站不同就整份更新：順序依中央、名稱用 label；中央沒有的舊代碼保留排最後（課程與報名紀錄還在引用），不刪。**不可在程式裡寫死獎銜清單、數量、代碼或用代碼名稱比高低**；「某獎銜以上」一律用 min_rank 交給中央判斷。（`u40-import.ts` 的獎銜對照只是舊資料匯入時把標題文字轉成代碼，不是獎銜清單。）
- **審核入口（串接指令 2026-12-09.7、檢查清單 59；杜杜龍 2026-12-07：會長自動可審核自己中心）**：`member.reviewer`＝職務含超級管理員／秘書／審核員／會長任一個，或本站審核群組成員；中央審核清單是否顯示以 `GET /v1/eligibility/reviews` 回 200 為準（`available`）。沒權限的提示一律寫「需要審核權限」，不寫「需要審核員」。

## 上手名字的關聯詞（串接指令 2026-12-09.8，檢查清單 60）
- 上手白金、上手鑽石、會後會小組白金領導人、系統、中心的建議清單：後端 `centralSuggest` 先讀 field-definitions，照每個欄位的 `suggest` 決定向中央要哪個詞庫（`suggestPoolOf`）；會後會小組現在是 `upline_platinum`。不要寫死 `pool=after_meeting_group`。
- 「同一個名字只放最高一邊（皇冠大使＞上手鑽石＞上手白金）、較低欄位也建議較高詞庫的名字」由中央處理：前端不再自己合併上手鑽石的詞庫、不自己去重或保存關聯詞。
- 行動大學沒有後台關聯詞管理的寫死詞庫清單（不適用）。

## 服務呼叫的速度（中央串接指令 2026-12-09.9，檢查清單 61，2026-12-08 已補上）
- **同一批會員要用的欄位合成一次 `members/lookup`**：`prefetchMemberFields(secret, subs, ["rank","job_title","avatar","join_date"])` 會把要查的會員取聯集、欄位一起帶，一次呼叫（100 位一批）；之後 `lookupSharerRank`／`lookupSharerTitle`／`lookupAvatar`／`lookupJoinDate` 直接用記憶體快取。新增「要一次讀好幾位或好幾個欄位」的畫面，一律先呼叫它，不要每個欄位各打一次（也省中央每分鐘 120 次的額度）。
- 中央的限制：只要有一個欄位沒授權，整批回 403 `field_not_allowed`。程式遇到這種情況自動退回「每個欄位各查一次」，有授權的欄位照常顯示。
- 服務 Token 照舊（中央不開簽章式呼叫）：同一個執行個體重複使用到剩 30 秒才換、同時的查詢共用同一次換發（`packages/server-shared/src/central-service.ts`）。
- **分段量測**：換 Token 與 `members/lookup` 每次都在伺服器紀錄寫一行 `central-timing <路徑> total=<我們等的毫秒> central=<中央處理毫秒>[ cold]`（取自中央回應的 `Server-Timing`），**只記數字與路徑，不記會員資料**。在 Cloudflare Workers Observability 用 `central-timing` 搜尋，就能分辨慢在中央處理還是網路。
- 測試：`apps/launch/tests/handoff-2026-12-09-9.test.ts`。

## 獎銜代碼改成官方英文名稱（串接指令 2026-12-09.11，取代 .10；杜杜龍 2026-12-08）
- 中央獎銜代碼是官方英文名稱、單字之間用底線：Bronze、Silver_Producer、Platinum、Founders_Platinum、Diamond、GAR_Executive_Diamond、Percent_15、Percent_12_Basic…（共 43 階，「無」仍是 none）。大小寫有分別，比對不可轉小寫。
- 行動大學存過的舊代碼（r15b、f_platinum…）與 .10 的無底線寫法（FoundersPlatinum…）用 migration `0187_rank_codes_official.sql` 一次換掉：課程獎銜門檻 `courses.min_rank_code`、單元主講人獎銜 `lessons.sharer_rank`、`sessions.rank_code`、相簿上傳門檻 `album_permissions.upload_min_rank`、`ranks` 階梯本身；已有新代碼列時只刪舊列。測試 `tests/rank-codes-migration.test.ts`。
- 獎銜高低一律照中央 field-definitions 的順序（`syncRanks`）。唯一保留的寫死代碼是「鑽石免費」門檻 `DIAMOND = "Diamond"`（`core/courses.ts`）與繳作業系統「鑽石以上」（`diamondUpCodes`），因為功能本身就是「鑽石以上」；U40 匯入從標題判讀獎銜的對照（`u40-import.ts`）也已改新代碼。
- 前台目前只顯示中文獎銜名稱，沒有地方顯示英文；之後要顯示英文時一律用中央的 `label_en`／`rank_label_en`，不可自己把代碼轉文字。
- **補漏（2026-12-08，migration `0188_rank_codes_sharers_reviews.sql`）**：0187 沒換到「其他分享者」`lessons.extra_sharers` JSON 裡的 `rank`（正式站 13 個單元）與獎銜審核紀錄 `review_log`（field_key='rank' 的 from／to／final，正式站 47 筆，舊代碼會在審核紀錄畫面直接露出英文代碼），0188 補上。**新增任何存獎銜代碼的欄位（含 JSON 裡的），都要存中央給的新代碼。**測試 `tests/rank-codes-0188.test.ts`。
- 收到舊代碼（舊版 App 快取、舊網址）一律先過 `currentRankCode()`（`apps/launch/src/rank-codes.ts`，對照表與中央 `src/amway/rank-codes.ts` 相同）再存：課程最低獎銜、單元分享者與其他分享者獎銜、相簿上傳獎銜。不要拿它把代碼轉成顯示文字（中文用 `ranks` 表、英文用中央的 `label_en`／`rank_label_en`）。
- `syncRanks` 防呆：中央沒有的舊代碼若名稱撞到中央的新代碼，名稱後面加「（舊代碼）」，避免撞名稱唯一限制而整批同步失敗（代碼改名時本站獎銜表就是因此一直沒跟上中央）。
- 行動大學 `INTEGRATED_VERSION` 升 2026-12-09.11。繳作業系統仍是 2026-12-09.8（.9 的項目 61「服務呼叫速度」還沒逐項核對），但已改好 `Diamond` 比對。

## 獎章版本與「我的獎章樣式」（串接指令 2026-12-09.12，杜杜龍 2026-12-09）
- 中央的獎章圖改成三套：**2019 A60 實拍版（2019_A60_PHOTO，預設）**、2019 A60 平面版（原本那套）、2016 版。原圖不壓縮、每張尺寸都不同（2016 版還有橫式的圖，例如鑽石 365×220）。版本清單一律讀中央，不寫死。
- **大小**（`features/rank-badge.tsx` 的 `badgeBox`，全站唯一一份）：同一個版本用同一個比例——顯示高度＝92×`height`÷`ref`（`ref`＝中央的 `badge.ref_height`，那個版本最高那張圖的高度），寬度照這張圖的比例，不拉長、不裁切；太寬（超過 110，依基準高度等比例）就整張等比例縮小，免得擠掉姓名。`RankBadge`（會員抬頭，閃光球仍用 art_top／art_bottom 定位）、`StaticRankBadge`（課程頁人物清單，可給 `maxWidth`）都用它。後端把 `ref_height` 轉成 `rankBadgeArt.ref`（`central-profile.ts`、`central-lookups.ts` 的 `badgeRef`），中央沒給就等於圖高。
- **徽章不能用全站共用的快取**：field-definitions 的 `badge_url` 是「這位會員選的版本」，所以 `rankBadges(token, sub)` 給 sub 時依會員另外快取 5 分鐘（`fdefs:<sub>`）；獎銜名稱與選項仍用全站那一份。別人的獎章（清單分享者名片）用 members/lookup 的 `rank_badge`，已經是對方選的版本。
- **選擇畫面**：設定頁「顯示」區的「我的獎章樣式」（杜杜龍 2026-12-20 從「帳號」區搬過來）（`app/settings/badge-set.tsx`）。三個版本並排（手機一列三格），每格顯示這位會員目前獎銜在那個版本的圖（沒有獎銜就用鑽石示意並註明），目前用的標「使用中」。**點一下就存**（沒有儲存鈕，所以不需要攔上一頁）；失敗退回原本的選擇並用 `flashText` 提示；成功後 `reloadMember()`，個人資訊卡立刻換新版本。選預設版本時送 `null`（之後杜杜龍換預設就跟著換）。
- 後端：`GET /api/v2/me/badge-set`（中央 GET /v1/me/badge-set＋field-definitions 的 `badges` 陣列組成示意圖；某版本沒有這個獎銜的圖時用預設版本的圖）、`PUT /api/v2/me/badge-set` body `{set: 版本代碼 | null}`（中央 PUT /v1/me/badge-set，需要 amway.write；成功清掉這位會員的徽章快取；中央 422 原文回畫面）。只限中央會員。

## 獎章只顯示本體、樣式只有自己看得到（串接指令 2026-12-09.13，杜杜龍 2026-12-09，取代上一段的「大小」與「別人看到的版本」）
- **只顯示獎章本體、每個一樣大**（杜杜龍選做法 A）：中央補了 `art_left`／`art_right`（圖案本體的左右緣），`rankBadgeArt` 多 `left`、`right`。`badgeBox`（`features/rank-badge.tsx`）的外框＝本體，本體高度一律是基準高度（抬頭 92、人物清單 70、選擇畫面 120），寬度照本體比例；整張圖照原比例放大、往左上移，四周透明空白藏在外框外（`BadgeBody`）。圖檔不裁切、不重存。本體太寬（2016 版的橫式橢圓）超過 `BADGE_MAX_W` 的比例時整個等比例縮小。閃光球用本體的比例位置。中央沒給左右緣（舊資料）就當作整張寬。`ref` 不再用來決定大小。
- **獎章樣式只有自己看得到**：會員選的版本只改變他自己看到的；他看所有人（自己、人物清單、個人頁、公開清單的分享者）都是他選的那一套。後端 `viewerBadgeLookup(token, sub)` 用看的人自己的 field-definitions 做對照、`restyleRank()` 把查到的別人獎銜換成那一套的圖（`SharerRank.rankCode`＝中央 fields.rank，只在伺服器內對照，不回給畫面）。訪客看公開清單時用中央 `members/lookup` 的 `rank_badge`（一律是預設版本）。
- **個人頁也顯示手動填的獎銜的獎章圖**（杜杜龍 2026-12-09）：沒綁定會員、或綁定了但會員中心查不到獎銜時，用教材上手動填的獎銜（和人物清單同一份資料），圖一樣用看的人選的那一套。
- 不做（杜杜龍 2026-12-09）：清單裡的獎章另外縮小、限制不超過那一列的高度。
- 「我的獎章樣式」的說明改成「只有你自己看得到」；設定頁入口副標題「選擇你看到的獎章圖版本（只有自己看得到）」。

- **獎章全站統一尺寸＝頭像高度 56（杜杜龍 2026-12-09「三款都太大、沒有置中；個人資訊卡〔認識他〕、首頁、我、人物清單要一致」，取代上兩條的「抬頭 92、人物清單 70」）**：`features/rank-badge.tsx` 的 `BADGE_SIZE = 56`（獎章本體高度，和會員抬頭的頭像 56 一樣高）、`BADGE_MAX_W = 84`（2016 版橫式橢圓最寬 84，約 84×54）。會員抬頭 `MemberHeader`（首頁、我、認識他）與課程頁人物清單 `people-grid.tsx` 都用同一個 `BADGE_SIZE`，靠右、上下置中、不超出那一列。至尊模式的抬頭仍是 1.8 倍（約 100，和放大後的頭像一樣高）；「我的獎章樣式」選擇畫面的示意圖 120 不變。**中央串接指令第 25、63、64 項寫的「抬頭 92」已請杜杜龍轉給中央改成新標準**（`docs/central-request-badge-size.md`）；在中央改好以前，若串接指令仍寫 92，**以這一條（56）為準**，不要改回 92。
- **獎章改成「寬度」一樣大、同寬欄位置中（杜杜龍 2026-12-09 第二次，取代上一條「高度＝頭像 56」）**：杜杜龍看了說扁寬的（銀章、2016 橢圓）看起來大很多、整排左邊參差不齊，決定**三套樣式一律寬度一樣**。`features/rank-badge.tsx`：`BADGE_WIDTH = 48`（本體寬度，全站唯一一個）、`BADGE_MAX_H = 80`（特別高的，例如平面版皇冠大使約 2 倍高，超過就等比例縮小）；`badgeBox(art, width, maxH)` 以寬度為準。`RankBadge`（會員抬頭：首頁、我、認識他）與 `StaticRankBadge`（人物清單）都放在同寬欄位裡左右、上下置中，整排對齊同一條中線；比頭像高的獎章會把那一列撐高一點，不溢出、不被切掉。至尊模式抬頭仍放大 1.8 倍；「我的獎章樣式」示意圖寬 96、最高 120。給中央的指令已同步改成這個標準（`docs/central-request-badge-size.md`）。
- **獎章「本身」一樣寬（杜杜龍 2026-12-09 第三次，串接指令 2026-12-09.15，取代上一條「外框寬度一樣 48」）**：杜杜龍發現鑽石特別窄——實拍版的獎章是斜放的照片（鑽石斜約 24 度、藍寶石約 18 度），外框一樣寬時斜得多的獎章本身比較窄。中央現在量好每張圖沿著斜邊的真實寬度 `plate_width`，每套樣式有顯示寬度 `plate_display`（以基準寬 48 換算，杜杜龍選乙方案並指定：**實拍版 34〔＝鑽石原本的寬度〕、平面版 40、2016 版 54**）。行動大學：`parseCentralBadge`／`badgeArtOf` 帶 `plate`、`display`；`badgeBox` 縮放比例＝(display × 基準寬 ÷ 48) ÷ plate，沒有這兩個數字（舊資料）才退回外框寬＝基準寬。`BADGE_WIDTH = 48` 仍是全站基準寬，欄位寬改成 `BADGE_COL = 56`（最寬的 2016 版約 54 也放得下），`BADGE_MAX_H = 80` 不變；閃光球大小以外框寬 48 為基準。數字一律照讀中央，不自己量、不寫死。
- **「我的獎章樣式」三個選項改成上下排列（杜杜龍 2026-12-09）**：每個樣式一整列（整列可點），左邊獎章示意圖（基準寬 72＝48 的 1.5 倍，三套的大小比例和其他畫面一樣）、右邊名稱與「預設／使用中」。
- **獎章完整顯示含陰影（杜杜龍 2026-12-09「右邊和下面被裁切，要完整顯示包括陰影」，取代串接指令 2026-12-09.15「外框 overflow hidden、藏起陰影」）**：`rank-badge.tsx` 的 `BadgeBody` 外框改 `overflow: visible`＋`pointerEvents="none"`；排版大小、置中、欄位寬照舊以本體（art_*）計算，本體以外的半透明陰影畫在外框外、不佔版面（平面版陰影在右下、實拍版在左下，2016 版沒有陰影）。放獎章的外層（人物清單列、樣式卡、會員抬頭）都不可 overflow hidden。給中央的指令與實測數字在 `docs/central-request-badge-shadow.md`（杜杜龍要回報中央統一納入規範）。
- **「我的獎章樣式」一個畫面放得下（杜杜龍 2026-12-09「不要超出一頁要在一個畫面內」）**：`app/settings/badge-set.tsx` 不用 `Screen`，自己用 `ScrollView` 量可用高度 `viewH` 與上方說明高度 `headH`，三張樣式卡平分剩下的高度（最高 136、最低 88），獎章示意圖跟著等比例縮小（三套一起縮、比例不變）；拿掉和頁面標題重複的「選擇獎章樣式」；「預設」與「使用中」排同一行。畫面真的太矮（例如手機打橫）才退回可以捲動。實測 390×844、390×700、iPad 820×1180 都不用捲動。
- **顯示寬度再調整、欄位寬 60（杜杜龍 2026-12-09，串接指令 2026-12-09.16）**：平面版 40 → 34、2016 版 54 → 58（實拍版 34 不變），數字由中央 `plate_display` 提供，行動大學不寫死；欄位寬 `BADGE_COL` 56 → 60（放得下 2016 版的 58）。中央同版本也把「完整顯示含陰影」寫進串接指令，並多給含陰影範圍 `full_left／full_top／full_right／full_bottom`（行動大學已先改成不裁切，排版只算本體，目前不需要讀 full_*）。
- **個人資訊卡的名字字高＝橘色獎銜框高度（杜杜龍 2026-12-09 第三次，取代「名字和獎銜字一樣大 14」）**：`member-header.tsx` 的 `NAME_FS`＝獎銜框一行時的高度 `RANK_BOX_H` 放大一成（中文字形只有字級約九成高，這樣字的上下緣剛好對齊框），粗體；名字太長時仍是獎銜框變 2～3 行並縮小，不縮名字。至尊模式（`stacked`）不變。
- **資料不全提醒只在進「我」頁（杜杜龍 2026-12-10，取代「每次進首頁與設定頁都自動彈出」與至尊模式「登入後自動帶到模式頁」）**：超派模式只有切到底部選單「我」（`features/me/me-page.tsx` 的 `useProfileGate(member, 模式不是至尊)`）才自動彈出 `ProfilePrompt`，關掉後下次再進「我」仍會彈，直到填完；首頁、設定頁都不再自動彈（點個人名片仍可手動開）。至尊模式不用上拉面板：每次開 App 第一次進「我」時帶到 `/mode?fill=1`（`useProfileRedirect(member, 是至尊)`），至尊首頁 `elder-search.tsx` 已移除轉跳。
- **會後會小組「無／不固定」勾了就鎖住輸入框（杜杜龍 2026-12-10 回報勾了「不固定」輸入框還有游標、看起來沒鎖）**：`profile-prompt.tsx` 會後會欄位：兩個勾只能擇一（存的值就是「無」或「不固定」其中一個）；勾選時先讓正在打字的輸入框失去焦點並收起鍵盤（`TextInput.State.currentlyFocusedInput()?.blur()`＋`Keyboard.dismiss()`），輸入框外層 `pointerEvents="none"`、透明度 0.45，點不進去；再按一次同一個勾＝取消鎖住、回到跟著上手白金。

## 「非 Amway 會員」勾選靠右對齊（杜杜龍 2026-12-10）
- 會員資料面板（`features/profile-prompt.tsx`）的「非 Amway 會員」勾勾整個靠右對齊（`alignSelf: "flex-end"`），其他「無」「不固定」勾勾不變。

## 「認識他」頁的職稱放在名字下一排（杜杜龍 2026-12-10）
- 職稱不再顯示「職稱：」三個字，也不另外放在資訊卡下面；改由 `MemberHeader` 的 `jobTitle` 參數放進名字下一排的資訊行最前面（和年資、編號、中心同一行，用「･」隔開，一行放不下自動縮小）。
- 沒有資訊卡（找不到會員也不是分享者）時才單獨顯示職稱文字。

## 會員資料面板加「職稱」、加入日期改成「加入年份」（杜杜龍 2026-12-10）
- 職稱＝中央 `job_title`（中央叫「頭銜」，這裡叫「職稱」），不另建欄位或詞庫。讀：`/me/central-profile` 回 `jobTitle`（陣列用「、」接起來）；寫：`PUT /me/central-profile` 的 `job_title`，伺服器拆成陣列（逗號、頓號、分號、斜線分開，最多 10 項、每項 50 字）送 `PUT /v1/me/profile/fields/job_title`，空白＝清空。
- 輸入時顯示中央關聯詞（`/me/vocab?pool=job_title`），照最後一個在打的字找，點選換掉最後一個。職稱不屬於 Amway 欄位，勾「非 Amway 會員」也照常顯示。
- 加入日期只留「年」下拉（標籤「加入年份」），月日刪除。中央 `join_date` 仍是 YYYY-MM-DD：選年份時沿用原本的月日，沒有就存 1 月 1 日；今年不超過今天。代改面板（`AssistEditSheet`）同樣只留年份。
- 職稱＋加入年份放同一列（面板最下面）。

## 超級管理員點別人的名字區塊＝幫他改基本資料（杜杜龍 2026-12-10；同日改成點名字區塊，點頭像維持看大頭照）
- 「認識他」頁：超級管理員（`isSuperAdmin`）點有綁定會員的名字區塊（`MemberHeader` 的 `onPress`），讀 `GET /assist/member/{sub}` 後開共用代改面板 `AssistEditSheet`（本名、獎銜、系統、中心、上手、會後會、職稱、加入年份）；儲存走中央代改 API，權限由中央把關（沒權限照中央的 403 顯示）。點頭像一律維持看大頭照（含超級管理員）。

## 基本資料表單與人物頁再調整（杜杜龍 2026-12-10）
- **職稱＝多標籤欄位**：一個框內可點建議（中央 `job_title` 詞庫）或自己輸入，按 ✕ 移除；寫回中央 `PUT /v1/me/profile/fields/job_title {value:[...]}`。職稱放在「真實姓名」右邊（姓名欄縮小約 5 個字寬），會員編號＋加入年份同一列、放在「非 Amway 會員」下方第一列。
- **會員編號只顯示會員自己輸入的**：中央的 `customized` 只有本人看得到，所以會員用行動大學時記下「是不是自己輸入的」（`member_profiles.number_own`，只存是／否，不存編號）；人物頁只有 `number_own = 1` 才顯示編號。
- **職稱有多個時獨立一行**（`MemberHeader`）：第二行職稱、第三行會員編號＋年資；只有一個職稱就和編號同一行。
- **點頭像＝人物照、點名字區（含獎章）＝基本資料**：本人在「我」頁、超級管理員在人物頁代改都一樣。超級管理員點他人頭像開 `SharerPhotoPanel`（變更、編輯、新增人物照），點名字或獎章開 `AssistEditSheet`；一般人點頭像仍是看照片。
- 代填面板按姓名旁的編輯鈕時，保留原本顯示的名字，不可變空白；沒改就離開不算修改。
- **代填面板（AssistEditSheet）欄位規則和會員自己的資料表單一致（杜杜龍 2026-12-10）**：版面維持兩欄一頁不捲動，但規則照本人表單——職稱多標籤（✕ 移除、點建議或自己打）；獎銜框內「無」勾選（存 none，清單不列「無」）；系統＝中央清單＋「其他」自訂（中心那格換成「自訂系統」輸入）＋「無」；中心只有寰宇系統才能選，非寰宇（含「無」）自動「無」、回到寰宇清空重選；會後會預設跟著上手白金，勾「無／不固定」鎖住輸入框；加入年份顯示「2015年」、可選到 1900 年。
- 代填面板**不做**的本人表單規則：會員編號、非 Amway 勾選（中央代填 API 不提供）；「通過／審核中」標籤與必填檢查（代改直接生效、不審核，窗口可能只補一部分資料）。

## 會員基本資料欄位模組 MemberFields（杜杜龍 2026-12-10，取代上面代填面板與本人面板各自的欄位版面）
- **唯一一份**：`apps/mobile/src/features/profile/member-fields.tsx`。「代填會員資料」面板（`AssistEditSheet`）與會員自己的「會員基本資料」（`ProfilePrompt`：新會員自動彈出、「我」頁、至尊模式頁）都用它；改欄位畫面或規則只改這一份，不可再各寫一套。
- **左右兩欄寬度 4：5（杜杜龍 2026-12-10）**：左欄（加入年份、獎銜、系統、中心）縮短、右欄（上手白金、上手鑽石、會後會）加寬，`styles.colLeft`／`colRight`；寫在共用模組裡，本人面板與代填面板一起變。
- 版面：姓名卡（頭像＋姓名，點筆改真實姓名、保留原字；**不再有「個人頁 ›」**）→ 職稱一整列（多標籤）→ extra（本人才有：會員編號＋「非 Amway 會員」）→ 左欄 加入年份、獎銜、系統、中心／右欄 上手白金、上手鑽石、會後會（兩格高）。至尊模式（`stack`）兩欄改上下排。
- **勾「無」又取消（還沒儲存前）要還原成勾之前的內容**（獎銜、系統、中心、會後會的無／不固定都一樣）；系統換成非寰宇時中心自動「無」，換回寰宇還原原本的中心。
- 模組只管畫面與欄位規則；必填（`bad` 橘框）、審核標籤（`tags`：通過／審核中／變更需再重新審核）、自訂系統提醒（`sysWarn`）、讀取與儲存由使用的地方傳入或處理。
- **兩邊一模一樣（杜杜龍 2026-12-10 再改）**：上拉面板一律用 `MemberEditSheet`（同檔，EditSheet＋MemberFields，取消／儲存）。會員自己的面板（新會員自動彈出、「我」頁點名字）與代填面板是同一個元件、同樣的欄位與排列；**已移除「訊息通知」列與「前往完整版會員中心」**。會員編號＋「非 Amway 會員」那一列兩邊都有：代填面板因中央還沒開放代改，這兩項鎖住（編號框顯示「中央尚未開放代改」），中央開放後只要傳入 `onToggle`／`onNumber` 就能用。至尊模式頁（放在頁面裡）沿用同一個 MemberFields，外框與檢視／編輯狀態不變。
- **會員編號欄移除、「非 Amway 會員」移到姓名列右上角（杜杜龍 2026-12-10）**：MemberFields 不再有會員編號欄（代填與本人面板都沒有）；「非 Amway 會員」勾勾放在姓名卡同一列右邊。會員編號也不再算必填：本人面板的 `missing`、`formComplete` 與後端 `profileGaps`（`central-member.ts`）都拿掉編號檢查，不會因為編號沒填而自動彈出。人物頁、資訊卡仍照 `number_own` 顯示會員自己填過的編號。
  - 勾勾右邊的文字分兩行「非 Amway／會員」、置中（杜杜龍 2026-12-11），讓姓名有更多寬度、不被截成「杜建…」。
  - 姓名下方第二行顯示暱稱（杜杜龍 2026-12-11，取代原本姓名後面的括號）：太長自動縮小字（13→最小 8）強制一行，本名與暱稱行高緊密（本名列不留 44 高，點擊範圍用 hitSlop 補）；這個面板**不能改暱稱**（只能改真實姓名），暱稱要到中央會員中心改。
- **必填、同上、年資（杜杜龍 2026-12-10，模組內唯一一份）**：
  - 必填＝`memberMissing()`（member-fields.tsx）：除了「職稱」全部必填（真實姓名、加入年份、獎銜、系統、中心〔系統是寰宇時〕、上手白金、上手鑽石、會後會）；勾了「非 Amway 會員」只剩真實姓名。本人面板、代填面板、至尊模式頁、`formComplete` 都用它；按儲存時沒填的欄位標橘框。後端自動彈出判斷 `profileGaps` 也把加入日期算進必填。
  - 上手鑽石框內「同上」勾選：勾了＝存成和上手白金一樣的內容、輸入框鎖住變淡，改上手白金會一起變；取消還原勾之前的內容。原本就和上手白金一樣的會員，打開時自動是勾的。
  - 加入年份上拉清單每一項寫「2015年（年資11年）」，今年寫「（年資未滿1年）」。

## 非會員上台者也能改「預設基本資料」（杜杜龍 2026-12-10）
- 人物頁上**沒綁定會員的上台者**：超級管理員點名字或獎銜標籤＝打開預設基本資料面板（`features/assist/sharer-defaults-edit.tsx` 的 `SharerDefaultsSheet`），畫面和規則一律用會員資料共用模組 `MemberEditSheet`（和代填會員資料、會員自己的面板一模一樣，含「非 Amway 會員」勾勾、必填規則）。已綁定會員的照舊走代填會員資料（以會員中心為準）。
- **資料存在中央「非會員人名簿」（2026-12-11.7 起，見下方「非會員上台者的基本資料存在中央人名簿」）**；網址：`GET/PUT /admin/sharers/defaults`（只有超級管理員；已綁定會員回 409；PUT 要中央超級管理員本人登入）。欄位檢查（獎銜、中心詞庫、加入年份格式）由中央做，錯誤標在對應欄位。舊的本地表 `sharer_defaults`（migration 0205）只剩搬家前的副本。
- 第一次打開還沒填過：先帶入教材上最近一筆手動填的獎銜與職稱。
- 誰會用到：人物頁（獎銜、職稱、年資、中心）、課程「人物」清單、課程列表與教材列的自動獎銜／職稱（`autoSharerInfo` 對沒綁定的名字讀它；教材上手動填的仍優先）。改名（`/admin/sharers/rename`）時中央一起改；綁定會員後不再使用。
- **面板上方的身分標示（杜杜龍 2026-12-10，只有超級管理員看得到）**：人物頁打開的面板最上面一個圖示＋文字膠囊：「已註冊會員」（人像圈，深色）／「已註冊・已綁定上台者」（連結，綠色）／「非會員（上台者）」（人像，灰色）。元件＝共用模組的 `MemberStatusTag`，`MemberEditSheet` 傳 `status` 才顯示；人物頁只有超級管理員才傳（`/people` 回 `bound`），會員自己的面板、協助窗口頁都不傳。
- **綁定前比對資料（杜杜龍 2026-12-10）**：手動把「非會員（上台者）」綁定給「已註冊會員」時，先比對非會員的基本資料（中央人名簿；人名簿沒有時用教材上最近一筆手動填的獎銜／職稱）和會員中心的資料；有差異的欄位一列一張卡片，**每個欄位獨立點選保留「非會員」或「會員」那一邊**（預設保留會員；會員沒填的預設用非會員）。按「綁定」＝綁定，選「非會員」的欄位再用代填寫進會員中心（會員會收到通知）。沒有差異就照舊確認一次。唯一一份＝`features/sharers/bind-compare.tsx` 的 `useBindFlow()`；上台者管理頁「綁定會員」面板、綁定建議「確認」、教材編輯選會員自動綁定都用它（「一次確認只有一位候選」的整批綁定不比對，保留會員資料；2026-12-11.7 起人名簿上的人也會在中央綁定，所以整批也要打字輸入 ok）。
- **超級管理員代替編輯可以不填必填欄位（杜杜龍 2026-12-10）**：代填會員資料（`AssistEditSheet`）與非會員預設資料面板，超級管理員按儲存不檢查必填；其他協助窗口照舊要填完。會員自己的面板也照舊。
- **加入年份選單不列最近 12 年（杜杜龍 2026-12-10）**：共用模組的加入年份上拉選單最新只到「今年－12」（年資 12 年），往前到 1900 年（`MIN_SENIORITY`）。已經存的較新年份照樣顯示在框裡。
- **鎖住的欄位只顯示灰色文字（杜杜龍 2026-12-10）**：會後會小組勾「無」或「不固定」時，框裡顯示同樣的字（「無」／「不固定」），灰色、不是輸入框、點不進去；上手鑽石勾「同上」也一樣（`NameBox` 鎖住時改用 `DisabledText`）。

## 非會員上台者的基本資料存在中央「非會員人名簿」（串接指令 2026-12-11.7，三、22、檢查清單 74；杜杜龍 2026-12-11 新決定）
- **取代**同日稍早的「非會員上台者的基本資料只存在行動大學」：杜杜龍 2026-12-11 新決定，還沒註冊會員的人（上台者、上手、配偶…）全生態系共用一份，存在中央人名簿。**人名簿是正本，行動大學不再保存這些基本資料欄位**，只在 `sharer_people`（migration 0207）記「上台者名字 → person_id」對照。上台介紹、人物照、課程上的角色仍存行動大學。
- 程式：中央呼叫 `apps/launch/src/central-people.ts`（`lookupPeople`、`getPerson`、`allPeople`、`peopleCall`、`peopleError`）；行動大學端 `core/people-registry.ts`（欄位對照 `personBody`、只送改過的欄位 `changedFields`、其他寫法 `cleanAliases`、搬家 `importSharerPeople`、清本地 `clearLocalSharerDefaults`）；讀取入口仍是 `core/sharers.ts` 的 `sharerDefaultsOf(db, env, 名字們, fresh?)`。
- **讀（任何人，訪客也行）**：服務 Token `POST /v1/people/lookup {display_names}`（一次最多 200 個，名字也比對其他寫法；`matched_names` 對到 person_id），結果（含查不到的）放記憶體 10 分鐘，同時查同一個名字只問一次；同音搜尋的本名用 `GET /v1/people`（全部分頁讀，快取 10 分鐘）。已綁定會員（`merged_into` 有值）的不用。
- **過渡期**：人名簿沒有、而且還沒搬過（`sharer_people` 沒對照）的名字，暫時用本地舊的 `sharer_defaults`；搬家確認、本地清空後這段自然不會用到。
- **寫（只有中央的超級管理員本人，用他在行動大學登入的會員 Token；`requirePeopleWriter`）**：預設基本資料面板 `PUT /admin/sharers/defaults`＝有 person_id 就 `PUT /v1/people/<id>`（只送改過的欄位，空白＝null 清空），沒有就 `POST /v1/people`；成功後記對照。錯誤：409 `duplicate_name`→「「名字」已經是「誰」的名字或其他寫法」（「其他寫法」那格橘框）；422→錯誤代碼 `invalid_field:<欄位>`，面板把那一格標橘框；其他非 200 一律「沒有權限修改人名簿（只有超級管理員）」。
- **其他寫法（aliases）**：面板最下面一格，一行一個（簡稱、英文名、常見錯字），最多 20 個；`MemberEditSheet` 的 `after` 放這一格。
- **欄位對照（搬家與新增共用 `personBody`）**：display_name＝這位上台者在行動大學顯示的名字（有真實姓名就用真實姓名，教材上也是顯示它），上台者名字不一樣時放進 aliases；legal→legal_name、title→job_title（陣列）、rank→rank、system→education_system、center→education_center、plat→upline_platinum、diam→upline_diamond、amg→after_meeting_group、join→join_date、nonAmway→non_amway；**空的欄位不送**。
- **改名** `POST /admin/sharers/rename`：舊名字是人名簿的正式名字就 `PUT {display_name: 新名字}`（中央自動把舊名字加進其他寫法、已存的上手值與夫妻名單一起換）；舊名字只是其他寫法就把那個寫法換成新名字。新名字已經是另一個人（409）＝行動大學照樣合併，回 `note` 提醒到中央後台人名簿處理。對照表跟著搬。
- **綁定會員** `POST /admin/sharers/link`（三個綁定入口與「一次確認全部」都走它）：人名簿上有這個人時先呼叫 `POST /v1/people/<id>/merge {member_id, take_from_person}`（take＝比對面板選「非會員」的欄位；**只有年份的加入日期不能帶**，那一列「非會員」選項鎖住），中央成功後才記本地綁定。**不能復原：畫面一律 `confirmDanger` 打字輸入 ok**。人名簿沒有這個人時照舊本地綁定＋代填（可以解除）。
- **上手的夫妻寫法中央自動轉**：`applyCoupleRules` 已刪除，行動大學不再自己轉。
- **一次性搬家**（上台者管理頁最上面「非會員人名簿（搬家）」卡片，`features/sharers/people-migrate.tsx`；只有超級管理員本人）：`POST /admin/sharers/people-import`＝①先把 `sharer_defaults`、`sharer_links`、`sharer_people` 照每週備份格式備份到 R2 的 `backups-once/sharer-defaults-<時間>/`（不貼到對話或 Issue；公開圖片網址讀不到）②匯入 `POST /v1/people/import`（一次最多 500 筆；跳過已綁定會員、已有對照的；職稱合併教材上手動填的）③比對 `results`（記對照）與 `failed`（名字、欄位、原因列在卡片上，可以「再搬一次」）。結果存在 `ui_settings` 的 `people_migration`（`GET /admin/sharers/people-migration`）。
- **清掉本地 `sharer_defaults`**：確認搬家正確、畫面都改讀中央後，**先告訴杜杜龍**，由杜杜龍在同一張卡片按「清掉本地舊資料」（打字 ok；`POST /admin/sharers/people-clear-local`，只清 `sharer_defaults`，對照表保留）。
- **人名網址** `/api/v2/internal/people`：已在人名簿（有對照）的上台者不再列出（中央關聯詞已用人名簿列他們）；全部都進人名簿後，可請杜杜龍在中央後台「App › 平台設定 › 人名網址」清空停用。
- **夫妻管理頁**：關聯詞的人名簿上的人（`source_label`「人名簿」、帶 `person_id`）列上有「人名簿」小標籤；選了帶 `a:{person_id}`／`b:{person_id}`（不和 member_id 一起送），欄位下方標示「已連到人名簿」；夫妻清單的 a／b 多 `personId`，顯示「（人名簿）」。
- 給中央的舊指令 `docs/central-request-guest-sharer-profile.md`、`docs/central-request-guest-sharer-cancel.md`（guest-profiles）仍作廢，不可呼叫 guest-profiles；人名簿是中央另外做的新功能（`/v1/people`）。

## 手動填的職稱彙整到會員基本資料（杜杜龍 2026-12-10：「你把全網的分享找的職稱，我手動填寫的，都同步彙整到會員基本資料的欄位」）
- 程式：`apps/launch/src/core/title-sync.ts`（`syncSharerTitles`）。來源＝教材第一位分享者職稱 `lessons.sharer_title`＋其他分享者 `extra_sharers` 的職稱（「、」「,」拆開）。
- **只加不刪**：基本資料原本的職稱全部保留，沒有的才補在後面（最多 20 個）。
- 已綁定會員：寫中央 `job_title`，要用**超級管理員自己的登入**；別人走協助窗口代改（先讀最新再合併），自己走 `/v1/me/profile`。非會員（串接指令 2026-12-11.7）：寫中央人名簿的 `job_title`（先讀最新再合併；人名簿沒有這個人就新增），**不再寫本地 `sharer_defaults.title`**；只有中央超級管理員本人、而且一次性搬家做完後才寫（搬家時已把教材職稱帶過去），其他人存教材時先跳過（`skippedGuests`），等超級管理員每天的整批同步。
- 什麼時候跑：①存教材或新增章節時，有填職稱就在背景同步那幾位（非超級管理員存檔時先跳過，等下一次超級管理員整批）；②超級管理員每天第一次打開 App，前端 `features/title-sync-daily.tsx` 在背景呼叫 `POST /admin/sharers/sync-titles` 整批同步一次。
- 教材上手動填的職稱照舊優先顯示（只有那一個就不輪播）；沒手動填的才自動帶會員的全部職稱並輪播。

## 非會員上台者改名字要立刻顯示（杜杜龍 2026-12-10 回報：幫別人改名字後重新整理沒更新）
- 預設基本資料面板（`SharerDefaultsSheet`）裡改的名字存成真實姓名（2026-12-11.7 起存中央人名簿的 legal_name），原本人物頁和人物清單沒讀它。
- 現在：`/people` 回 `legalName`（非會員＝預設基本資料的真實姓名），人物頁資訊卡與上方標題、分享標題都優先顯示它；`/people/list` 每人附 `legal`（和原名不同才有），人物清單顯示它，搜尋（文字與讀音）也找得到。
- 網址與連結仍用原本的上台者名字（教材上填的名字），不會因為改真實姓名而失聯。
- **教材上的上台者名字也顯示真實姓名**（杜杜龍 2026-12-10 同意）：`autoSharerInfo` 對非會員回 `legal`；課程詳情、中心頁重播、搜尋索引的教材都多帶 `sharerShown`（額外上台者帶 `shown`）。前台 `sharerList`／`sharerLine`／`SharerLine` 顯示它，「認識他」連結與編輯畫面仍用教材存的 `sharer`；搜尋真實姓名也找得到。教材資料本身不改。


## 夫妻管理（杜杜龍 2026-12-11；串接指令 2026-12-11.2 已完成，檢查清單 69）
- 需求：設定頁新增「夫妻管理」（超級管理員），可綁定、解除、換夫妻名字先後順序、自訂顯示簡稱；夫妻成員可以是還沒註冊的人（只有名字）；中央「兩個相同會員編號 → 詢問綁定夫妻」的那種也要在這頁看得到、能管理。
- 顯示規則：上手白金、上手鑽石**強制**存成夫妻二人「甲&乙」（或簡稱）；會後會小組白金領導人**不強制**，可選單人或夫妻二人。
- 杜杜龍決定**夫妻資料存在中央**、行動大學只做管理頁。給中央的指令：`docs/central-request-couples.md`。中央回報新版本後：照實際網址做設定頁「夫妻管理」（登記進 `features/settings/menu.ts` 與權限總表 `PERM_PAGES`、上一頁要攔、解除用 `confirmSheet`），關聯詞照 field-definitions 的夫妻模式呼叫，不寫死；再升 `INTEGRATED_VERSION`。中央還沒做好之前不要在行動大學另建一份夫妻資料。
- **已完成（2026-12-11.2）**：
  - 設定頁「夫妻管理」`app/admin/couples.tsx`（人員與權限組、只限超級管理員 `canUseSuperPage`、`PERM_PAGES` 為 locked）：搜尋、載入更多、綁定一對（`EditSheet`，上一頁會詢問）、修改名字（已註冊會員的名字鎖住，要本人到會員中心改）、誰在前、簡稱；解除用 `confirmDanger`（打字 ok），中央回 `unbound: true` 時提示相關會員資料已改回單人。
  - 後端轉接 `routes/assist.ts` 的 `/assist/couples`（GET／POST／PATCH／DELETE，用會員 Token 呼叫中央 `/v1/eligibility/assist/couples`）；中央錯誤（already_in_couple、duplicate_display、display_too_long、same_person、404）由 `coupleDeny` 轉成中文。
  - 關聯詞：`centralSuggest` 依 field-definitions 的 `couple_mode` 帶 `&couple=`（`coupleModeOf`），不寫死。儲存後畫面一律用中央回傳的值，App 不自己把名字轉成夫妻。
  - ~~行動大學自己存的上手名字用 `applyCoupleRules` 轉換~~（2026-12-11.7 起非會員資料存中央人名簿，中央自動轉，`applyCoupleRules` 已刪除）。顯示會員的上手照舊用 members/lookup。

## 夫妻獎銜同步（串接指令 2026-12-11.3、檢查清單 70；杜杜龍 2026-12-11）
- **夫妻的獎銜永遠相同，全部由中央執行**：本人改、窗口代改、超級管理員改、審核通過，中央都在同一次寫入把配偶一起改。行動大學**不做任何同步邏輯、不存副本**。
- 顯示「與配偶同步」：中央回 `award_synced_with`（配偶 id 或名字，沒有是 null）。本人會員資料（`centralProfileView` 的 `awardSyncedWith`→`profile-prompt.tsx` 獎銜標籤）、代填面板（`toAssistMember`→`assist-edit.tsx` 的 `tags.rank`）都在獎銜旁顯示；審核清單（`central-reviews.tsx`）有值時寫「夫妻二人同步」。
- 存檔後更新畫面：寫入回應的 `updated_members`（含配偶）一律交給 `forgetUpdated()`（`central-profile.ts`）清掉記憶體快取，畫面重讀就拿到中央的新值；適用本人存欄位（`centralWriteField`）、代改（`PUT /assist/member/:id`、`orders.ts` 的會員資料修改，回傳 `updatedMembers`）、審核決定（`centralDecide`）、夫妻新增／修改。
- 夫妻管理（`app/admin/couples.tsx`）：名單顯示夫妻共同獎銜 `rank`；新增或連結會員時中央回 409 `award_mismatch`，後端轉成 `{ ok: false, awardMismatch }`（不當錯誤），畫面跳出上拉面板 `AwardPick` 列出兩人獎銜＋「用較高的」，選完帶 `award`（代碼或 `"higher"`）重送；選錯回 422 顯示「選的獎銜不在清單內」。配偶之後才註冊：**2026-12-11.4 起改成從名字關聯詞選會員**（見下一段），PATCH 帶 `aMemberId`／`bMemberId`；那一方已連結會回「這一方已經連結會員」。
- 配偶被連帶改獎銜：**改用 2026-12-11.4 的 `member.rank_synced` 事件**（見下一段），不要用 `member.profile_changed` 猜原因。

## 夫妻名字關聯詞、獎銜同步事件、人名網址（串接指令 2026-12-11.4、檢查清單 71；杜杜龍 2026-12-11）
- **夫妻管理的兩個名字欄**一律用 `features/couples/couple-name-field.tsx` 的 `CoupleNameField`，資料讀中央 `GET /v1/eligibility/assist/couples/people`（後端轉接 `GET /assist/couples/people`，超級管理員本人 Token，不保存、不寫日誌；429 顯示「查得太快了」）：
  - 點到欄位先列一次（空白＝最新會員），打字 200 毫秒後再查；每列頭像（沒有用 App 圖示 `ThumbFallback`）、名字、小字「會員｜獎銜｜中心」或「行動大學｜未註冊｜上台者」（來源用中央的 `source_label`）。
  - 選會員＝連同 `member_id` 送出（POST 的 a／b 帶 `memberId`），欄位下方標示「已連到會員帳號」；之後手動改字就取消連結、只送名字。
  - `couple` 有值的列變灰、寫「已和○○綁定」，點了只跳鎖頭提示、不能選；另一欄已選的人（同會員或同名字）不列。
  - 修改一對時：已連帳號的那一位鎖住（只顯示），還沒連的可以改名字或從關聯詞選會員（PATCH 帶 `member_id` 連上帳號）；兩人獎銜不同照第 70 項的 `AwardPick` 處理。
  - 舊的「已經註冊了：連結會員」按鈕已拿掉（關聯詞就能選會員）；`features/assist/member-picker.tsx` 仍給協助窗口管理用。
- **獎銜同步事件**：中央對被連帶改獎銜的配偶送 `member.rank_synced`（同時還有一則 `member.profile_changed`，兩則順序不一定）。`routes/system.ts` 收到 `rank_synced` 才發站內通知「獎銜已與配偶同步」並清掉這位會員的快取（新獎銜一律重新讀取）；若同一次寫入的 `profile_changed` 先到、已發了「你的獎銜申請有結果了」，就把那則（2 分鐘內）刪掉換成同步通知；`profile_changed` 後到時，`notifyReviewResult` 2 分鐘內只發一則的規則會自動略過。行動大學沒有顯示中央通知，所以不會和中央的「您的獎銜已與配偶同步為○○」重複。
- **人名網址（給中央讀未註冊上台者）**：`GET https://learn.hglobal1985.com/api/v2/internal/people?q=&limit=10`（`internal-people.ts`；路由在 `routes/system.ts`，`api.ts` 的 `NO_SESSION` 已加入，不查登入身分）。
  - 驗證：`Authorization: Bearer <APP_BRIDGE_SECRET>`，用共用的 `bridgeAuthorized`（常數時間比對，金鑰沒設、少於 16 字或不對一律 401）。
  - 只回「還沒綁定會員的上台者」（章節／教材的上台者與其他上台者，排除 `sharer_links` 已綁定的），`{items:[{name, note:"上台者"}]}`，最多 10 筆、名字最長 50 字；q 空白回出現次數最多的。不回獎銜、中心、聯絡方式；本機實測 0.01 秒內回應。
  - 中央後台「App › 平台設定 › 人名網址」按「測試」看到「收到 N 個名字」就是成功。


## 夫妻各自的顯示名稱、獎銜共用或各自維持（串接指令 2026-12-11.5／2026-12-11.6、檢查清單 72、73；杜杜龍 2026-12-11）
- **整對的「簡稱」已拿掉**：夫妻管理面板（`app/admin/couples.tsx` 的 `CoupleSheet`）兩個名字欄下方各一個「顯示名稱（可不填）」，送 `a.short`／`b.short`（PATCH 只送改過的；空白＝改回名字）；PATCH 一律送 `short_name: null`（後端 `routes/assist.ts` 固定帶）。已連會員帳號的那一位名字鎖住，但顯示名稱、獎銜仍可改。
- **獎銜共用或各自維持**：新增時一定要選（`SegmentTabs` 不預設，沒選不能存，後端也擋 `rank_mode_required`），送 `rank_mode`。
  - 共用＝顯示「共同獎銜」下拉，改過才送 `award`（不選就交給會員中心決定；兩人不同時照第 70 項的 `AwardPick` 選）。
  - 各自維持＝兩個名字下方各一個獎銜下拉（含「沒有獎銜」），只送改過的 `a.rank`／`b.rank`；已註冊會員也能設定（中央直接改他本人的獎銜）。
  - 共用時誤送 a／b 的 rank，中央回 `shared_mode`，後端轉成中文提示。
- **顯示**：清單標題、解除確認用中央回的 `label`（各自維持＝名字後面括弧獎銜），名字旁寫「顯示為○○」，下面一行寫「共同獎銜：○○」或「各自維持獎銜」。面板裡的預覽在畫面上照同一規則先組（儲存後以中央回傳的為準）。獎銜下拉的選項由 `GET /assist/couples` 一起回（`rankOptions`，中央 field-definitions，不列「無」）。
- **會員自己綁定配偶（`/v1/me/spouse` 的 `rank_mode`）**：行動大學沒有這個畫面（在會員中心網站做），不適用；以後若要在 App 內做，按「綁定」前一定要先問共用或各自維持。
- **上手白金／上手鑽石等欄位**：存的一律是 `display`（不含獎銜）；行動大學顯示上手時不帶獎銜，所以不用 label。以後要在上手旁帶獎銜時，改用 `GET /v1/couples/resolve` 回的 `label` 顯示，存資料仍用 `display`。
- **修正（杜杜龍 2026-12-11 回報「修改夫妻」出現「找不到這一對夫妻」）**：總路由表傳給處理函式的只有網址括號抓到的部分（第 0 格就是編號），夫妻的修改、解除原本誤用第 1 格，送給中央的網址變成 `.../couples/undefined` 而 404。現在一律用 `coupleIdOf()`（`routes/assist.ts`，先解碼再編碼，測試 `tests/couple-id.test.ts`）。新增帶編號的網址時，記得處理函式的第二個參數是「括號抓到的值」陣列，從第 0 格開始。

### 會員資料／上台者面板顯示夫妻綁定（杜杜龍 2026-12-11）
- 超級管理員在人物頁打開「會員基本資料」或「上台者預設資料」面板時，最上面身分膠囊（已註冊會員／上台者（已註冊且綁定上台者名字，杜杜龍 2026-12-11 改成只寫「上台者」三個字）／非會員上台者）旁邊，若這個人已經綁定夫妻，多一個膠囊「與 ○○ 是夫妻 ⊗」（杜杜龍 2026-12-11 改字：身分改「非會員上台者」不加括弧；夫妻改「與 ○○ 是夫妻」不寫「綁定」）（○○＝配偶的顯示名稱，沒有就用名字）。
- 點這個膠囊＝解除這一對夫妻：和夫妻管理頁同一套 `confirmDanger`（要輸入 ok），送 `DELETE /assist/couples/:id`，成功後膠囊消失。
- 元件：`apps/mobile/src/features/couples/couple-tag.tsx`（`CoupleTag`＋`findCouple`）；`MemberEditSheet` 的 `couple` 參數（只有傳了 `status` 的面板才帶）。查法：`GET /assist/couples?q=`，**先用真實姓名查、再用暱稱查**（杜杜龍 2026-12-11 回報：馬文修的會員名字是暱稱 Matte，只用暱稱查找不到）；比對在 `couple-match.ts`（測試 `apps/mobile/tests/couple-match.test.ts`）：會員用會員編號比對，夫妻名單那一側沒有會員編號時，暱稱或真實姓名相同也算；上台者（未註冊）用名字比對。夫妻資料一律以中央為準，不在行動大學另存；查不到或失敗就不顯示膠囊。

### 會員本人也看得到自己的夫妻膠囊（杜杜龍 2026-12-11）
- 會員自己的「會員基本資料」面板（「我」頁點名字、新會員自動彈出）最上面也顯示「與 ○○ 是夫妻」膠囊（`SelfCoupleTag`，`MemberEditSheet` 的 `selfCouple`）。**只能看、不能點**；解除仍由超級管理員在夫妻管理或代填面板處理。不是夫妻就不顯示。
- 後端 `GET /me/couple`（`routes/my.ts`）：會員本人沒有權限讀夫妻名單，所以用服務 Token 的 `GET /v1/couples/resolve`（`resolveCouple`，快取 10 分鐘），依序拿會員中心的真實姓名、暱稱去查；回 `{display, partner}`，`partner` 由 `couplePartner()`（`central-lookups.ts`，測試 `tests/couple-partner.test.ts`）從 display 去掉自己那一半；分不出來就顯示「夫妻：整對 display」。不另存夫妻資料。
- **個人頁（「認識他」，`/<會員代碼>`、`/people`）訪客也可以看（杜杜龍 2026-12-12，取代「需登入」）**：`GET /people` 不再要求登入；沒登入時課程相關內容（上台教材、學習中／已完成、留言）只列瀏覽權限是「所有人」的課程，獎章用預設樣式。畫面 `app/people.tsx` 拿掉登入提示。
- **網址結尾多一個「/」自動轉到沒有斜線的同一頁**（`worker.ts`，308；例 `/TW9475831/` → `/TW9475831`），不再顯示 Not found。

## 團隊學習看板（杜杜龍 2026-12-12）
- **〔已作廢：杜杜龍 2026-12-20「我的團隊整個頁面的相關功能程式碼都要彻底移除干净，從此以後不會再用到了」〕** 頁面、組織圖、`/assist/team-learning`、`/assist/me` 的 isLeader／teamCount 都已刪除，下面內容只留作歷史，不可照著重做。
- **是什麼**：設定 ›「**我的團隊**」那一組（2026-12-12 由「我負責的會員」改名，杜杜龍回報找不到入口；裡面兩頁：我負責的會員、團隊學習看板）多一頁「團隊學習看板」（`app/admin/team-learning.tsx`，功能總表 `menu.ts`、`PERM_PAGES` 已登記為固定權限）：我負責的夥伴有沒有在學——最近學習日、最近 30 天完成幾堂（`TEAM_RECENT_DAYS`）、總共幾堂／幾門課；分頁「全部／有在學／久沒學／沒開始」（久沒學＝學過但超過 30 天沒新進度，最久沒學的排最前面）、搜尋姓名、點一列進他的個人頁。
- **誰看得到誰＝和「我負責的會員」完全同一份**：名單與權限全由中央判斷（`GET /assist/team-learning` 用本人 Token 讀中央 `assist/members`，與 `/assist/members/all` 共用 `readAssistMembers`）。中心審核員自動看自己中心；上手白金／上手鑽石／會後會小組要看自己的團隊，由超級管理員在「協助窗口管理」指定範圍。**沒有另外做一套「上手自動看下線」的權限，也沒有動中央**。
- **資料**：學習狀況來自行動大學自己的 `lesson_progress`（完成的教材），在請求當下用名單的會員 id 對照；名單不保存、不寫日誌（協助窗口的既有規定）。不在名單裡的人不會出現。
- **白金以上自動看到自己的團隊（杜杜龍 2026-12-12 決定；中央串接指令 2026-12-12.1，三、24、檢查清單第 76 項，`INTEGRATED_VERSION`＝`2026-12-12.1`）**：資格全由中央判斷，行動大學不自己比獎銜。`GET /assist/me` 多回 `isLeader`、`teamCount`（轉自中央 `team/me`，非 200 當作沒有）；看板名單多一個來源 `GET /assist/team-learning?src=team`（轉中央 `team/members`，欄位同 `assist/members`，共用 `readAssistMembers`）。畫面把「協助窗口負責的會員」與「我的團隊」分別讀完再合併，**同一位會員（memberId）只列一次**；選了窗口範圍時只看那個範圍。設定頁入口條件＝`isHelper || isLeader`（`SettingsCtx.isLeader`）。**只能看**：白金以上不是窗口的人，「我負責的會員」（可代改）仍然看不到。名單不保存、不寫日誌。

## 我的團隊改成「圈圈組織圖」（杜杜龍 2026-12-12，取代上面「團隊學習看板」的清單、分頁、搜尋與灰色說明）
- **〔已作廢：杜杜龍 2026-12-20「我的團隊整個頁面的相關功能程式碼都要彻底移除干净，從此以後不會再用到了」〕** 頁面、組織圖、`/assist/team-learning`、`/assist/me` 的 isLeader／teamCount 都已刪除，下面內容只留作歷史，不可照著重做。
- **畫面**（`features/team/team-learning.tsx` 的 `TeamLearningBody`，在「我」頁的「我的團隊」格）：每位夥伴一個圈圈（名字＋獎銜），用線連出上下線；最上面的圈圈＝登入者本人。**預設全部展開**；整張圖可以用手指（或滑鼠）拖曳移動；右下角有放大、縮小、回到我的位置；右上角「全部收起／全部展開」。
- **單獨收起**：有下線的圈圈下方有小按鈕（「－」收起、「＋人數」展開）；收起時圈圈仍顯示名字與獎銜，框線變橘色、按鈕顯示收起了幾位。
- **不放灰色小字說明**（杜杜龍指定移除）。沒有資格時仍是 `EmptyState`＋`TEAM_LOCK_REASON`。
- **上下線怎麼連**（`features/team/team-tree.ts`，純計算；2026-12-12 杜杜龍更正，取代原本「對不到就掛在我底下」）：**只照會員資料實際填寫的上手連線，資料沒記錄的不替他決定位置**。每個人（名單裡的夥伴＋我自己）的上線＝他填的上手白金，沒填才用上手鑽石；上手白金如果不是名單裡的人，照樣畫一個「只有名字」的圈圈（虛線框、不能點），它上面再接填寫者寫的上手鑽石。**不論是不是會員，有填就畫**。名字比對用本名或暱稱，夫妻「甲&乙」拆開比；「無、不固定、同上」不算名字；會後會小組不用來連線。沒有任何上手的人自己是一棵獨立的樹（排在旁邊、沒有線連到我）；我所在的那一棵排第一，所以我的上手鑽石→上手白金→我會畫在最上面。我自己的上手讀 `GET /me/central-profile`。同一個人的下線排在他正下方的同一列，不換列。「回到我的位置」＝把我的圈圈放到畫面左右正中間。
- **點圈圈**＝夥伴資料卡（`TeamMemberSheet`，上拉面板）：大頭照、獎銜與獎銜徽章圖、學習中／已完成／上台／留言的**總數**（不列清單，來源 `GET /people?sub=`）、會員基本資料（中心、系統、上手白金、上手鑽石、會後會小組、加入年份、職稱；來自名單，不另存）、按鈕「個人頁」與「檔案庫」（＝他的 Line儲存櫃；沒有儲存櫃時按鈕灰色並說明）。上台記錄、留言的細節在個人頁。
- `/assist/team-learning` 每列多回 `nick、avatarUrl、system、uplineDiamond、afterMeetingGroup、joinDate、jobTitle`（`TeamLearningRow`）；畫面會把名單全部讀完（一頁一頁接著讀）。名單照舊只放記憶體、不寫資料庫與日誌。
- **我的團隊改成獨立整頁＋手勢優化（杜杜龍 2026-12-12）**：「我」頁按「我的團隊」另開 `/team`（`app/team.tsx`，上方工具列照常、返回＝「我」頁；舊網址 `/learning?tab=team` 自動換成 `/team`；還不能用的人照舊在「我」頁下方看說明）。整頁都是組織圖：**沒有外框**、和頁面同底色、不用 `Screen`（所以沒有右下角半透明上下快捷鈕）。手勢（`team-learning.tsx`）：一指拖曳、**兩指放大縮小**（以兩指中間為中心、跟手同步，位置與倍數放在動畫值、不重畫圈圈；0.3～2.2 倍）、網頁滑鼠滾輪移動／觸控板捏合或 Ctrl＋滾輪縮放；**拖曳邊界**：圖的邊緣最多到畫面中線（任何圈圈都能移到正中間，但圖永遠至少佔半個畫面），超出時越拉越緊、放手自動彈回。右下角四顆：放大、縮小、看全圖、回到我的位置（都有平滑動畫）。上方「找夥伴」搜尋框（共用 `AlbumSearchBar`）：輸入名字列出符合的人，點了自動展開他上面收起的人、移到畫面中間並亮橘色粗框 3 秒。底部選單把 `/team` 算在「我」（`nav-tabs.tsx`）。
- **我的團隊第二版：頭像、獎章、安麗公司、縮放分段（杜杜龍 2026-12-12，取代上面「最上面的圈圈＝登入者本人」「0.3～2.2 倍」「右上角全部收起」「右下角四顆」）**：
  - **一進來「我」在畫面正中央**（左右上下都置中，1 倍）；使用者動過畫面（拖曳、縮放、按工具）後，名單繼續讀進來也不再自動移回。
  - **所有人共同的上線＝「安麗公司」**：組織圖最上面一格，大頭照用課程的 A 標誌（`AmwayIcon`），不是會員、不能點；沒填上手的人各自一棵樹，全部接在它底下（`team-tree.ts` 的 `buildTree` 回傳 `company: true` 的根，取代看不見的總根）。
  - **每個人都有大頭照**（中央的 `avatar_url`；我＝登入者頭像）；沒有或讀不到圖一律用同一張「人頭代表圖」（`PersonPlaceholder`，灰底人形，不用 App 圖示）。我＝粗綠框＋左上角「我」。
  - **縮放分段**（位置不變、只換格子內容；`DETAIL_S`＝0.9、`OVER_S`＝0.6）：放大到 0.9 倍以上＝頭像右上角加**獎銜獎章圖**（一半蓋在頭像上）、文字三行：**真實名字、中心、最高的一個職務**（`topRole`：超級管理員＞總部秘書＞秘書＞會長＞審核員＞課務＞音控＞小編＞報名窗口＞收費窗口＞其他照中央順序）；0.6～0.9＝頭像＋名字＋獎銜文字；**0.6 以下（字太小）＝獎章圖取代頭像、名字放大到 30**（沒有獎章的人照樣顯示頭像）。每行字放不下就自動縮小（依字數估算，中文 1 字寬、英數 0.66），不換行、不截斷；圖裡的字不吃全站字體放大（`dataSet.noScale`）。
  - **完整職務點頭像才看**：資料卡「會員基本資料」多一行「職務」（全部，用「、」隔開）；資料卡頭像、獎章同一套（人頭代表圖、`StaticRankBadge`）。點自己的頭像也打開自己的資料卡。
  - **後端**：`GET /assist/team-learning` 每位多回 `rankBadge`、`rankBadgeArt`（用 `viewerBadgeLookup`＝**看的人自己選的獎章版本**，和全站顯示別人獎章同一套）、`roles`（中央 `roles` 的名稱）。只轉給畫面，不保存。
  - **排版**（`layout`，杜杜龍 2026-12-12 第三次指示，取代直角線與方陣）：**像太陽光一樣一層一層分開**——每個人的下線全部排在他正下方的**同一列**（不換列、不排方陣），上線在下線群正中間；連線一律**直線**，從上線（收起鈕下緣）直接拉到每一位下線頭像上緣，放射出去，**不用直角折線**。**看全圖、全螢幕也維持這種排法**，下線多時整張圖很寬、縮到非常小沒關係（不可為了放得進畫面改成方陣或換列）。
  - **檢視身份可以看那位會員的團隊**（杜杜龍 2026-12-12 問「為什麼無法檢視組織圖」→ 請中央開放，串接指令 2026-12-12.3 第 78 項）：檢視身份時，`/assist/me` 與 `/assist/team-learning?src=team` 用**超級管理員本人的 Token**（`viewAs.token`，只放記憶體）帶 `as_member_id=<被檢視的會員>` 呼叫中央 `team/me`、`team/members`（`routes/assist.ts` 的 `teamCaller`），看到的和他本人一模一樣；協助窗口名單（assist/*）不代看。名單只放記憶體、不保存、不寫日誌，非 200 當作看不到。限制：他自己的上手白金／上手鑽石要本人登入才讀得到，所以代看時「他」直接接在安麗公司底下（上面不畫他的上手）。在「我的團隊」頁上直接切換身份時，畫面只用「現在這位」的上手資料（`profData`：示範／檢視身份一律不用），不可留著切換前本人的上手（杜杜龍 2026-12-12 回報 Grace 上面畫成杜杜龍的上手）。
  - **右下角工具（圖示＋小字）**：全螢幕／離開全螢幕、全部收起／全部展開（同一顆兩種狀態）、看全圖、回到我、放大、縮小。
    - **看全圖＝整張圖一定完整放進畫面**：最小倍數改成「0.3 或整張圖放得下需要的更小倍數」（以前固定 0.3，大團隊放不下，杜杜龍回報「仍然很多圈圈在螢幕外圍」）。
    - **全螢幕**：蓋住上方工具列與底部選單（`Modal`），瀏覽器也收起網址列（`enterFullscreen`，iPhone 不支援就鋪滿畫面）；**上一頁／返回手勢＝離開全螢幕**（`useBackToClose`），離開時 `exitFullscreen`。進出全螢幕時，原本在畫面中間的那一點仍在中間。
    - **全部收起**＝除了「安麗公司 → … → 我」這一路，其他有下線的人都收起（我的第一層下線照樣看得到）；有任何人收起時同一顆變「全部展開」。收起／展開（單一位或全部）後，**被按的那一位留在畫面原來的位置**，不會因為圖變大變小跳走。
  - **整頁禁用「按住下拉重新整理」**（杜杜龍 2026-12-12）：`TeamLearningBody` 外框與圖框（含全螢幕）加 `dataSet.noPullRefresh`，上下拖曳圖不會拉出重新整理。
  - **其他**：空白處**點兩下放大**（1 倍以下→1 倍、2 倍以下→2 倍、更大→回 1 倍，以點的位置為中心）；找夥伴的結果多顯示中心。

- **會員基本資料表三項修正（杜杜龍 2026-12-12，新註冊會員）**：
  - **加入年份取消「不列最近 12 年」**：選單從今年開始往前到 1900 年，今年標「（今年）」（`member-fields.tsx` 的 `yearOpts`；取代 2026-12-10 的限制）。
  - **真實姓名維持空白、Google 名稱放暱稱**：沒填真實姓名時大字顯示灰色「（請填寫真實姓名）」，不再拿 Google 名稱代替，點編輯也不預先帶入；暱稱（第二行）還空著時自動帶入 Google 登入名稱，按儲存一併寫回會員中心（`profile-prompt.tsx` 的 `apply`）。打的真實姓名和暱稱一樣也不會被清掉。
  - **按儲存有欄位沒填＝紅字寫出是哪幾個**：「還沒填：真實姓名、獎銜…」（欄位中文名稱唯一一份在 `MEMBER_KEY_LABEL`，會後會小組名稱用中央給的），同時那幾格照舊標框。
- **程式更新絕不影響登入（杜杜龍 2026-12-12 永久指示，違反視為嚴重錯誤）**：會員一旦登入，不論部署更新、會員中心忙碌或斷線、網路不穩，永久維持登入，除非本人按登出。做法：① 前台換發憑證（`api/central.ts` 的 `refresh`）**只有會員中心回 401 `invalid_refresh` 才清除登入**（2026-12-15.4 起，取代原本 400／401／403 都清），其他任何錯誤一律保留；② 開機時 `/me` 回未登入、換發又沒成功但長期憑證還在＝當成連不上，先顯示上次的會員（`state/session.tsx`）；`reloadMember` 連不上時保留目前畫面；③ 伺服器驗證 Access Token（`packages/server-shared/src/central-verify.ts`，兩個 App 共用）抓不到會員中心公鑰時用舊公鑰，連舊的都沒有就丟出 `KeysUnavailable`（請求變伺服器錯誤），**不回「未登入」**（剛部署的新伺服器還沒有公鑰，以前會員中心慢一點就被當成沒登入）。測試 `apps/launch/tests/keys-unavailable.test.ts`。**不可以**：改登入憑證存放的鍵名（`hglobal.learn.refresh` 等）、清空 localStorage、把版本號綁進登入資料、讓新版要求重新登入。

- **組織圖與檢視身份修正（杜杜龍 2026-12-12）**：① 組織圖不再顯示「（只有名字）」；獎章縮成頭像一半大，中心放在頭像圓周右上 45 度，一半壓在照片上。② 檢視身份切到另一位時，「我的團隊」先清掉前一位的組織圖、收起狀態、搜尋字，再用新身份重抓（`team-learning.tsx` 的 `shownSub`）。③ 共用讀取 `useApi`：換人（登入、登出、檢視身份切換）時先清掉手上的資料、不拿快取裡前一個人的資料出來；要抓的網址變成 null（例如檢視身份時不抓本人的大頭照清單）時也清掉舊資料——以前「我」頁在檢視身份後按上一頁，頭像會留著本人的照片。

## 上手白金、上手鑽石的名字也列入「分享者與會員綁定」（杜杜龍 2026-12-12）
- 會員自己在基本資料填的「上手白金」「上手鑽石」名字，和分享者一樣出現在設定 › 分享者與會員綁定：清單裡可以綁定會員、自動比對建議也會比對（本名優先、暱稱其次、本站找不到再查會員中心，規則同分享者）。
- 來源：`core/sharers.ts` 的 `uplineNameIndex`——用過行動大學的會員（`member_profiles` 最近 2000 位）向會員中心讀上手欄位（`lookupUplines`，只放記憶體、**不存資料庫**）。一格寫兩個人或名字後面接獎銜時用 `splitUplineNames` 拆開：依「、，,/&＋與 空白」拆，去掉結尾的獎銜名稱（`ranks` 表）與「老師／大使／皇冠／鑽石／白金」，整段就是獎銜的丟掉，剩 2～5 個字才算名字。
- 綁定頁每列多一行「N 位會員填他當上手白金／上手鑽石」；沒有上台教材的寫「還沒有上台教材（不會出現在課程「人物」）」，自動比對建議卡多一個「上手名單」標籤。
- **課程 › 人物不變**：只列有登記上台教材（而且看的人看得到）的人；只出現在上手名單、沒有教材的人不會出現。
- 綁定後存的仍是 `sharer_links`（名字鍵→會員），和分享者同一套；之後這個人被登記成上台者時自動就是已綁定。
- 測試：`apps/launch/tests/upline-names.test.ts`。
- **組織圖：上手名字後面接獎銜也算同一人（杜杜龍 2026-12-12 回報有兩個王儷凱）**：會員把上手寫成「王儷凱皇冠大使」時，組織圖原本對不到會員「王儷凱」，多畫一個只有名字的圈圈。`team-tree.ts` 的 `buildTree` 比對名字時，原字對不到就去掉結尾的獎銜再比（獎銜＝名單裡每個人的獎銜＋`RANK_WORDS` 常見獎銜與「大使／老師」，長的先去）；不在名單裡的人，「李四鑽石」與「李四」也合併成同一個圈圈，名字顯示去掉獎銜後的。這是畫面上的比對，**和「分享者與會員綁定」無關**（綁定不影響組織圖）。測試：`apps/mobile/tests/team-tree.test.ts`。

## 全站只用本名，不用暱稱（杜杜龍 2026-12-12）
- 行動大學**永久不顯示、不使用「暱稱」**：所有畫面、分享卡、搜尋、比對、匯出，名稱一律是中央會員的**本名（`legal_name`）**；沒填本名的舊會員顯示 `NO_LEGAL_NAME`＝「（未填本名）」。
- Google 帳號註冊時，Google 的名稱只在背景寫進中央的「暱稱」（`display_name`），本站不讀、不顯示。
- **本名正本在中央**：`member_profiles.name` 只是複本（存本名），登入時（`profileSummary`）與每天排程 `refreshProfileNames`（每批 100 位、超過 1 天沒檢查的，`name_checked_at`）從中央同步；一批 ≥5 位卻全部讀不到本名時這批不動（避免中央暫時不給本名把大家清空）。在 App 改本名＝寫回中央。
- 會員資料表的「真實姓名」一開始就是可以直接打字的輸入框（和上手白金一樣，不用先按修改圖示）；「加入年份」改名「加入安麗年份」。
- 分享文字範本用 `{姓名}`（舊的 `{暱稱}` 仍可用，代入的也是本名）。
- **會員資料上拉面板：填完＋審核通過後預設鎖住（杜杜龍 2026-12-12，比照至尊模式）**：`profile-prompt.tsx` 上拉面板（新會員彈出、「我」頁點名字）在「資料全部填完（`formComplete`）而且獎銜、中心沒有審核中（`reviewDone`）」時，打開就是淡色鎖住、不能點（`MemberFields` 的 `readOnly`；上拉面板透明度 0.35，杜杜龍 2026-12-12 要求更淡）；按鈕列變成「關閉｜編輯」，「編輯」是紅色填滿（`dangerSolid`，和至尊模式同一顆），按了才恢復「取消｜儲存」可以改。沒填完或審核中照舊直接可改。共用 `EditSheet` 新增 `onEdit`（有傳＝儲存鈕換成「編輯」）。
- **會員資料面板下拉欄位文字完整顯示（杜杜龍 2026-12-13）**：獎銜、系統、中心、加入年份等下拉欄位（`member-fields.tsx` 的 `PickBox`）裡的文字（包含灰色的「（未填）」「先選系統」）不可出現「…」：用 `FitPickText` 量出可用寬度，放不下就依字數自動縮小字級（最大＝內文字級、最小 9），一行完整顯示。
- **自己沒填本名時資訊卡寫「按這裡填資料」（杜杜龍 2026-12-13）**：首頁、「我」頁的自己資訊卡（`MemberHeader` 有傳 `onPress`＝點了開資料編輯）若本名是空的或 `NO_LEGAL_NAME`，名字位置改顯示「按這裡填資料」，點了開會員資料面板；看別人的資訊卡、清單仍顯示「（未填本名）」。
- **會員資料面板已填的值用綠色字（杜杜龍 2026-12-13「避免混淆」）**：`member-fields.tsx` 裡可編輯的欄位，已填寫的內容（真實姓名、職稱輸入、加入年份、獎銜、系統、中心、上手白金／鑽石、會後會小組、編號等）一律用 `c.accentText` 綠色；未填的提示字（「（未填）」「請填寫真實姓名」「輸入或點選」）維持灰色 `textMuted`；鎖住的欄位照舊淡化灰色。
- **已填的值改亮綠＋粗體；關聯詞選單一律往上顯示（杜杜龍 2026-12-13 第二版，取代上一條的 `accentText` 綠與 2026-12-03「關聯詞排在欄位正下方」）**：已填寫的內容用 `useFilledStyle()`（`member-fields.tsx`：淺色 `#12924F`、深色 `#6FD39A`，字重 800）；上手白金、上手鑽石、會後會小組、自訂系統的關聯詞選單（`NameBox` 的 `sug`）預設 `up`，浮在欄位正上方，不會被下方的取消／儲存列與鍵盤擋住。
- **下拉欄位文字最多兩行（杜杜龍 2026-12-13 第二版，取代上面「一行完整顯示」）**：`FitPickText` 一行放得下就用原字級一行；放不下改成兩行（行高 1.25 倍），兩行仍放不下才縮小字級（最小 9），一樣不出現「…」。
- **下拉欄位文字先縮小、再換兩行（杜杜龍 2026-12-13 第三版，取代上一條「放不下先換兩行」）**：`FitPickText` 放不下時先縮小字級維持一行（最小 12）；縮到 12 仍放不下才換兩行，兩行字級依每行字數計算、最大 13、最小 9（行高 1.2 倍），不會把欄位撐高，也不出現「…」。「（未填）」「先選系統」等灰色預設字同樣適用。
- **職稱關聯詞改成「框下一列滑動膠囊」（杜杜龍 2026-12-13 從五款設計選 A 款，取代職稱的浮動下拉清單）**：打字時職稱框正下方出現一列可左右滑的「＋ 建議」膠囊（`member-fields.tsx` 的 `jtSugRow`／`jtSug`：淡綠底、綠框、高 36），點一下就加入成職稱膠囊；排在表單裡、跟著捲動，不浮出、不蓋住其他欄位。上手白金等名字欄的關聯詞仍是往上浮的清單。
- **往上的關聯詞選單列高緊密、高度不超出畫面（杜杜龍 2026-12-13「第一排被螢幕切到」）**：`SugList` 每列最小高 32（上下內距 4）、字 15／行高 20；整個選單最高 136（約 4 列，多的在選單內捲動），往上浮時第一排不會被面板上緣切掉。
- **職稱建議列看得出可以滑（杜杜龍 2026-12-13 從五款設計選 D 款）**：`member-fields.tsx` 的 `JobSugRow`：膠囊列上方一行「建議職稱（點一下加入）」，右邊「目前頁 / 總頁」；下方一排頁碼圓點（目前頁是加長的綠色），滑動時跟著變。建議只有一頁（全部放得下）時不顯示頁數與圓點。
- **勾選帶出的值也算已填（杜杜龍 2026-12-13）**：上手鑽石勾「同上」顯示的名字、會後會小組勾「無／不固定」顯示的字，一律和其他已填欄位一樣用亮綠粗體（`useFilledStyle`），並用 `FitPickText` 放不下自動縮小或換兩行（不再出現「…」）；欄位仍鎖住不能打字。取代 2026-12-10「鎖住的欄位只顯示灰色文字」對這兩格的規定。
- **勾選「無」的結果也用亮綠粗體；上手鑽石「同上」不可空白（杜杜龍 2026-12-13）**：獎銜、系統、中心勾「無」（包含中心因系統是「無」自動帶出的「無」）框裡的「無」，和其他已填欄位一樣亮綠粗體；只有「（未填）」「先選系統」這類提示字是灰色。上手鑽石勾「同上」但上手白金還沒填時，框裡顯示「無」（亮綠粗體），不再空白。
- **上手白金等名字欄的建議改成 D 款膠囊列、放在該排正下方整列寬（杜杜龍 2026-12-13 從五款選第 1 款，取代「往上浮的關聯詞清單」）**：`member-fields.tsx` 的兩欄改成一排一排排（年份｜上手白金、獎銜｜上手鑽石、系統＋中心｜會後會小組），哪一格在打字，`sugRow` 就在那一排正下方放 `NameSug`（共用 `SugChipRow`：上方「建議上手白金（點一下填入）」＋頁數、可左右滑的膠囊、下方頁碼圓點）。點一下＝填入（換掉原本的字）並收起；上手鑽石勾「同上」、會後會勾「無／不固定」時不顯示建議。自訂系統的建議出現在第三排下方。至尊模式（單欄）順序變成年份、上手白金、獎銜、上手鑽石、系統、中心、會後會小組。
- **建議膠囊列出現就自動捲到看得見（杜杜龍 2026-12-13「預設看不到，要手動往下滑」）**：`SugChipRow`（職稱與上手白金等名字欄共用）一出現就在網頁版呼叫 `scrollIntoView({ block: "nearest" })`（出現後 80ms 一次、450ms 等鍵盤升起後再一次），只捲到剛好看得見，不會跳太多。
- **還沒打字不跳出建議（杜杜龍 2026-12-13）**：職稱與上手白金等名字欄的建議膠囊列，只有欄位裡已經打了字才出現；只是點進空白欄位不顯示。
- **會員資料面板的聰明關聯詞（杜杜龍 2026-12-13）**：取代「四欄都要先打字才跳出建議」（那條只保留給上手白金）。
  - **上手白金**：要先打字才跳出建議。
  - **上手鑽石**：一點欄位（還沒打字）就跳出「所選上手白金那位會員自己填的上手鑽石」（標題「〇〇的上手鑽石」）；上手白金不是已註冊／已綁定會員、或那位會員沒填，就不跳。打字後恢復一般關聯詞。
  - **會後會小組白金領導人**：還沒打字時，只列和本人所選「中心」相同中心的白金（標題「同中心的白金」）；沒選中心、或沒有同中心的白金就**不跳出任何名單**（杜杜龍 2026-12-13 再指示，不可顯示全部名單）。打字後照輸入文字找關聯詞，同中心的排最前面。
  - **系統**：一點就跳出。
  - **職稱**：一點輸入框就先列「熱門職稱」（本站會員在中央填的職稱＋教材上手動填的職稱，依人數排序，後面接中央詞庫）；打字後照一般關聯詞。
  - 後端：`GET /me/vocab` 多兩個參數 `plat=`（上手鑽石、q 空白時）、`center=`（會後會小組）；職稱 q 空白時回熱門。邏輯在 `core/upline-hints.ts`（名字對會員＝已綁定分享者 `sharer_links`＋本名相同的本站會員 `member_profiles.name`，夫妻「甲&乙」拆開各查；沒註冊的人用中央人名簿的中心）。**會員的上手鑽石、中心、職稱只放記憶體快取，不寫資料庫、不寫日誌。**前端 `useSuggestions(..., extra)` 帶參數，`NameSug` 決定何時跳出。
- **建議膠囊列電腦版也能左右滑（杜杜龍 2026-12-13「電腦版熱門職稱無法左右滑動」）**：`SugChipRow`（職稱、上手白金等名字欄共用；會員資料面板與教材上台者框都用）在電腦上可以①滑鼠按住拖曳 ②滾輪上下轉＝左右捲（到頭了才讓外面上下捲）③右上角「‹ ›」箭頭換頁 ④點下方頁碼圓點跳頁。拖曳與滾輪用共用的 `packages/ui/src/lib/desktop-hscroll.ts`（`useDesktopHScroll`），全站其他橫向膠囊列要給電腦用時一律掛它，不要另寫。按下滑鼠不會讓輸入框失焦（否則建議列會跟著收起）。

### 夫妻管理：預設共用獎銜＋自動用較高的（杜杜龍 2026-12-13）
- 綁定一對夫妻時「夫妻的獎銜」預設選好「共用獎銜」，共同獎銜下拉第一項「自動：用兩人中較高的獎銜（預設）」（送中央 `award: "higher"`）；也可以手動改成「各自維持獎銜」或指定一個獎銜。清單上共用但沒記獎銜的顯示「共用獎銜：自動用兩人中較高的」。程式：`app/admin/couples.tsx`（`HIGHER`）。

- **夫妻自動配對建議＋一對一審核（杜杜龍 2026-12-13）**：設定 › 夫妻管理最上方「可能是夫妻（N）」。
  - 只掃 `/Award` 短網址指到的系列（`short_links` slug=Award，目前是「安麗表揚大會」）裡每則教材的上台者名單（第 1 位＋其他上台者，依順序）。
  - 規則（`adjacentPairs`，`routes/assist.ts`）：看第 i、i+1 位，任一位已經在中央夫妻名單裡、或這一對被按過「不是夫妻」→ 第 i 位當單身跳過、從 i+1 繼續；否則列入建議、跳到 i+2。同一則教材出現一次就算；多則重複只列一次並記幾則。
  - 一次只審一對：「確認是夫妻」打開原本的綁定面板（兩人已帶好，綁定會員的帶 member_id、人名簿上的帶 person_id；獎銜預設共用＋自動較高）；「不是夫妻」寫進 `couple_rejects`（migration 0240）；「略過」只在這次畫面先跳過。
  - 下方「看已排除的配對」可恢復；只列落單的人（其中一位後來已確認綁定成夫妻就不顯示他，兩位都是夫妻的整筆不列，杜杜龍 2026-12-13）。網址：`GET /assist/couple-suggestions`、`POST`／`DELETE /assist/couple-suggestions/reject`（只限超級管理員；夫妻頁在權限總表是 locked）。測試：`apps/launch/tests/couple-suggestions.test.ts`。
- **分享者與會員綁定頁不顯示短網址文字（杜杜龍 2026-12-13）**：卡片不再顯示「短網址 learn.hglobal1985.com/…」與「舊網址…也永遠有效」，分享鈕照樣分享短網址；左邊改放「出現在幾門課、幾堂」。卡片版面另出五款設計等杜杜龍挑選。
- **上手白金、上手鑽石、會後會小組白金領導人：一律先打字才跳出建議，且只列有關聯的名字（杜杜龍 2026-12-13 晚上，取代上一條「上手鑽石／會後會一點就先列建議」）**：`member-fields.tsx` 的 `NameSug` 三欄都要先打字；建議只留「名字裡有打的字」的（不分大小寫、全半形、空白），中央回來但不含打的字的名字一律不顯示。會後會打字後同中心的仍排最前面。系統維持一點就跳；職稱維持「熱門職稱」。

## 夫妻配對建議的「單身」設定（杜杜龍 2026-12-13）
- 夫妻管理頁「可能是夫妻」卡片下方有兩顆「○○ 是單身」：按了這個人以後**不再列入配對建議**（和已經是夫妻的人一樣跳過，往後繼續配對）。
- **不公開、不寫入中央會員系統**：只存在行動大學 `couple_singles` 資料表（migration 0243），網址 `POST`／`DELETE /assist/couple-suggestions/single` 只有超級管理員能用；畫面只出現在夫妻管理頁（超級管理員專用）。
- 「看已排除的配對與單身」面板最上面列出單身的人，按「恢復」取消單身、重新列入配對。被標成單身的人不再重複出現在「不是夫妻」的列表。

## 分享者與會員綁定：C 款緊密清單＋「⋯」選單（杜杜龍 2026-12-13 從五款選 C）
- 「所有分享者」改成一張白底清單、一人一列（像課程「人物」頁）：照片（右下角相機）＋名字＋「出現在幾門課、幾堂·最近日期」＋上手名單小字＋右邊綁定狀態膠囊（✓會員名字／未綁定）＋「⋯」。
- 點照片＝改人物封面照；點這一列其他地方或「⋯」＝從下方跳出功能選單：個人頁、綁定會員／更換會員、改名字、人物封面照、合併、分享短網址、解除綁定。
- 不能用的保持顯示、灰色：沒有短網址＝「分享短網址」灰色；還沒綁定＝「解除綁定」灰色。程式在 `app/admin/sharers.tsx`（`menuOf` 選單）。

## 人名簿的人併進會員後，名字對照改指向會員（2026-12-14）
- `POST /admin/sharers/link` 合併成功（人名簿的人併進會員）時，同一批寫入會把 `sharer_people` 這個名字的 `person_id` 改成會員編號。以前只記綁定、對照還留著已經被合併的舊人名簿編號。
- 已修正的舊資料：陳秋玲、王儷凱、李翠莉、李孟謙、陳溢銳（依操作紀錄 `sharer.merge` 的「舊編號 → 會員編號」更新）。

## 安麗新朋友、專用值「不知道」、如何得知此 App？（杜杜龍 2026-12-14，串接指令 2026-12-14.1 第 25 項，C 款）
- **資料只存中央**：`amway_newcomer`（布林）、`app_referral`（選項代碼）、`app_referral_detail`（最長 50 字）都用會員本人 Token 寫 `/v1/me/amway/fields/…`；行動大學不保存。代填面板走 `PUT /assist/member/:id`（一樣轉給中央 `eligibility/members/<id>/profile`）。
- **文字與選項一律讀中央**（`central-profile.ts` 的 `newcomerParts`）：「非安麗會員」＝field-definitions 的 `non_amway_label`；必填欄位＝`newcomer.fields`；「不知道」＝`newcomer.unknown_value`；選項＝`app_referral.options`；補充問句與建議詞庫＝`app_referral_detail.detail_when`。中央沒有這些定義時畫面照舊（不顯示安麗新朋友）。
- **畫面（共用模組 `member-fields.tsx`，會員自己的面板與代填面板同一份）**：姓名列右邊兩個勾勾「安麗新朋友」（上）、「非安麗會員」（下）；勾了非安麗會員就藏起安麗新朋友（中央會自動存 false）。勾了安麗新朋友：職稱、獎銜、會後會隱藏（已存的值保留、不送），改成三段綠色分段標題「基本資料（加入安麗年份、系統、中心**強制同一列三格**，杜杜龍 2026-12-14；系統選「其他」時第三格換成自訂系統；中心的審核標籤貼在外框上緣右邊）」「帶我認識安麗的人（上手白金、上手鑽石）」「我怎麼找到這個 App？（單選）」。
- **「不知道」**：上手白金、上手鑽石、系統、中心的欄名右邊有小勾選（`FieldBox` 的 `corner`），勾了存「不知道」、框鎖住，取消還原勾之前的內容；「無／同上」只在沒勾安麗新朋友時出現。系統是「不知道」時中心可以選（`centerOpen`）。
- **如何得知此 App？**：一排三格方塊（`ReferralPick`），選一個其他變超淡（opacity 0.28，仍可按、按了換選並清空補充說明）；選朋友介紹／Line群組時**被選的方塊移到第一排最左邊、輸入框放在它右邊同一列**（杜杜龍 2026-12-14：原本蓋住第二排的輸入框在手機上被擋在下半段看不見），建議膠囊列（`SugChipRow`，同上手白金）接在這一列下面，其他方塊排在最後；朋友的建議中央另回 `member_suggestions`（已註冊會員名字，排前面）。方塊外面一定要包等寬格子（`styles.slot`），否則選中的粗框會讓寬度不一致。
- **必填**（`memberMissing` 的 `newcomer` 參數）：加入年份、系統、中心（系統是寰宇或「不知道」才要）、上手白金、上手鑽石、如何得知此 App（`ref`）；選朋友介紹／Line群組時補充說明也必填（`refDetail`，杜杜龍 2026-12-14）。
- **「我怎麼找到這個 App？」是固定欄位（杜杜龍 2026-12-14）**：跟職稱一樣，安麗會員、非安麗會員、安麗新朋友三種狀態都顯示在面板最下面（`MemberFields` 最後一段，不再只在新朋友狀態出現）。必填規則：安麗新朋友一定要選；安麗會員與非安麗會員可以不選（避免每位舊會員一打開就被要求補填）；不論哪種狀態，選了朋友介紹／Line群組補充說明就必填（`memberMissing` 的 `refDetail` 參數，放在非安麗判斷之前）。非安麗會員存這兩個欄位要中央允許（中央對 Amway 欄位會回 `403 amway_disabled`），已寫好給中央的請求 `docs/central-request-referral-non-amway.md`。
- **身份三選一（杜杜龍 2026-12-14，取代姓名列右邊的「安麗新朋友／非安麗會員」兩個勾勾）**：`MemberFields` 的 `identity` 參數。還沒存過真實姓名的新會員一打開面板，第一個畫面只有三個大選項「安麗會員／安麗新朋友／非安麗會員」（每個有一行小字說明），選了才出現對應欄位；之後姓名列右邊顯示目前身份＋「重選身份」按鈕，按了回到三選一（已填的內容保留）。已經存過資料的會員直接看到欄位。代填面板（`assist-edit.tsx`）也一樣，但「非安麗會員」灰色不能選（中央代改沒有這個開關）。中央沒有安麗新朋友定義時只列兩個。
- **「如何得知此 App？」三種身份都必填（杜杜龍 2026-12-14，取代上一條的選填）**：`memberMissing` 的 `refDetail.required`。非安麗會員的做法：這兩個是中央 Amway 欄位，關掉 Amway 後中央會擋，所以 `PUT /me/central-profile` 在「這次才選非安麗會員」時**先存 `app_referral`／`app_referral_detail`，再關 Amway**（`routes/my.ts` 的 `refFirst`）；**已經是非安麗會員**（中央 enabled 已是 false）的人這題灰色不能填、不算必填，畫面寫「會員中心開放後才能填這一題」，等中央照 `docs/central-request-referral-non-amway.md` 開放。按儲存時這題沒填，面板自動捲到它（手機上它常在最下面被擋住看不到）。
- **會員基本資料版面 v2（杜杜龍 2026-12-14 看模擬圖後定案）**：有 `identity` 時由上而下：①**身份列**（淡綠底一整列：「身份 安麗會員」＋右邊「重選身份」按鈕，不再和姓名擠同一列）②**真實姓名**整列 ③**「我怎麼找到這個 App？」**（三種身份都在姓名下面同一個位置，標題旁橘色小字「必填・單選」；選項方塊圖示放在文字左邊）④依身份：安麗會員＝「安麗資料」分段（職稱（可不填）→ 兩欄一樣寬：加入年份｜上手白金、獎銜｜上手鑽石、系統｜中心 → 會後會小組白金領導人獨立一整列）；安麗新朋友＝基本資料（年份、系統、中心一列三格，「不知道」放在格子最下面一行，欄名才能完整顯示）＋帶我認識安麗的人；非安麗會員＝「其他資料」只有職稱（可不填）。**「無／同上／不固定／不知道」小勾選一律放在欄名那一行的右邊**（三格一列時例外放最下面），下面整行留給內容；沒選的下拉顯示「請選擇」、輸入框顯示「請輸入」（取代會被擠成兩行的「（未填）」）。
- **「我怎麼找到這個 App？」五個方塊強制同一列（杜杜龍 2026-12-14，取代上面「一排三格、被選的移到第一排最左邊」）**：圖示在上、字最多兩行、放不下自動縮小（`TileText`，最小 9）；選朋友介紹／Line群組時，補充說明輸入框放在這一列正下方整列寬。**App Store、Play 商店先灰色不能選**（`REF_SOON`），按了在方塊下面靠右顯示黃色系小膠囊「○○：準備中，敬請期待」；換兩行時自己斷行（有空白斷空白、英文接中文斷交界、否則從中間平分，避免「朋友介／紹」）；標題旁不再顯示「必填・單選」（杜杜龍 2026-12-14 移除）；開放時把代碼從 `REF_SOON` 拿掉即可。注意：這兩個方塊的 `accessibilityState` 不可標 `disabled`，網頁版會整個不能按、跳不出提示。
- **安麗新朋友的中心「不知道」不用先選系統（杜杜龍 2026-12-14）**：中心格的「不知道」勾選永遠可以按，不再跟著系統灰掉；勾了中心就顯示「不知道」。之後若選了非寰宇系統，中心照舊自動變「無」。
- **送出順序**（`PUT /me/central-profile`）：Amway 勾選 → `setNewcomer` → 其他欄位同時送 → `app_referral_detail`（要等 `app_referral` 存好）→ 獎銜。
- **會員基本資料欄名再改（杜杜龍 2026-12-14）**：會員基本資料面板裡的「職稱」改叫「**職業/職稱**」（三種身份都是，有身份時寫「職業/職稱（可不填）」；缺填提示也用這個名字）；安麗新朋友的分段標題「基本資料」改叫「**安麗基本資料**」；年份格欄名一律寫「**加入年份**」（四個字，三格一列時才放得下，取代 2026-12-12 的「加入安麗年份」；缺填提示仍寫「加入安麗年份」比較清楚）。教材「上台者」框的共用職稱欄位維持叫「職稱」（`JobTitleField` 預設值沒改）。
- **安麗會員的中心「無」不用先選系統（杜杜龍 2026-12-14）**：還沒選系統時，中心的「無」也可以直接勾（勾了中心顯示「無」）；會員自己先勾的「無」之後選系統（不論是不是寰宇）都保留，不會被自動還原。只有選了非寰宇系統（中心自動變「無」）時，「無」才是灰色鎖住。
- **選身份畫面不放說明小字（杜杜龍 2026-12-14）**：「請先選擇你的身份」三個選項只顯示身份名稱（安麗會員／安麗新朋友／非安麗會員），下面的灰色說明小字移除；只有代填時灰色不能選的選項，才顯示「代填時不能改成這個身份」。
- **安麗會員欄位順序再調整（杜杜龍 2026-12-14）**：「安麗資料」職業/職稱下面兩欄一樣寬，**左欄由上而下：加入年份、系統、中心；右欄由上而下：我的獎銜、上手白金、上手鑽石**（實際是三排：年份｜我的獎銜、系統｜上手白金、中心｜上手鑽石；系統選「其他」時左下中心格換成自訂系統），會後會小組白金領導人仍在最下面一整列。「獎銜」欄名一律改叫「**我的獎銜**」（缺填提示也是）。窄到要單欄堆疊時依排序：年份、我的獎銜、系統、上手白金、中心、上手鑽石。
- **空白就彈出提醒、新朋友加職稱、準備中膠囊移到標題列（杜杜龍 2026-12-14）**：
  - **除了職業/職稱，其餘欄位有空白，新舊會員進首頁／「我」頁都自動彈出提醒**。伺服器的缺填判斷（`central-member.ts` 的 `profileGaps`）改成和畫面的 `memberMissing` 同一套：安麗新朋友＝加入年份、系統、中心、上手白金、上手鑽石（獎銜、會後會畫面上沒有，**不可**列入，否則會一直彈出卻填不到）；安麗會員＝再加獎銜、會後會小組白金領導人；三種身份都要「如何得知此 App」（中央有定義才檢查），選了朋友介紹／Line群組補充說明也要填。已經是非安麗會員（中央 Amway 關閉）只檢查真實姓名，因為中央不讓寫推薦來源欄位。以後改必填規則，前端 `memberMissing` 和後端 `profileGaps` 一定要一起改。
  - **安麗新朋友也有「職業/職稱（可不填）」**：放在最下面「其他資料」（和非安麗會員同一個寫法），可以儲存（`NEWCOMER_KEYS`、代填面板 `ncKeys` 加上職稱）。
  - **「準備中，敬請期待」膠囊只寫這一句**（不再加 App Store／Play 商店名稱），放在「怎麼找到 App？」綠色標題列右邊、強制同一列（`SecTitle` 的 `right`、`SoonPill`）；標題精簡成「**怎麼找到 App？**」。
- **身份名稱改名（杜杜龍 2026-12-14）**：畫面上的「安麗會員」改叫「**安麗事業經營者**」、「安麗新朋友」改叫「**安麗會員消費者**」，「非安麗會員」不變（唯一一份在 `member-fields.tsx` 的 `ID_LABEL`；選身份畫面、上方身份列都讀它）。程式代號（amway／newcomer）、中央欄位（amway_newcomer）與規則文件裡的舊稱呼不變，看到「安麗新朋友」就是指「安麗會員消費者」。
- **切換身份不清掉資料（杜杜龍 2026-12-14 永久）**：三種身份（安麗事業經營者／安麗會員消費者／非安麗會員）不論怎麼切換，已經填過或曾經填過的資料都保留；在欄位較少的身份按儲存時，**被隱藏的欄位絕對不送出**（不送就不會被清空），之後切回欄位較多的身份，資料自動回來。規則唯一一份在 `features/profile/identity-keys.ts` 的 `sendableKey`（會員自己的面板用它挑要送的欄位），有測試 `tests/identity-keys.test.ts` 鎖住；代填面板只送消費者畫面上有的欄位（`ncKeys`）。行動大學不可自己另存一份 Amway 資料當備份（資料正本規則），保留靠會員中心：已請中央保證「改成非安麗會員」也不清除 Amway 欄位（`docs/central-request-keep-amway-fields.md`，要貼給中央）。注意：中央規定改成非安麗會員時 amway_newcomer 會自動變 false，所以從非安麗會員切回來時要重新選一次身份，但欄位的值都還在。
- **所有會員都要重選一次身份（杜杜龍 2026-12-14）**：身份三選一是必選。資料表 `member_profiles.identity_at`（migration 0245）記「什麼時候選過」（不記選了哪一種，身份本身在會員中心）；這個欄位是 2026-12-14 才加的，所以**之前的舊會員一律是空白＝要重選**。`GET /me` 回 `identityConfirmed`，沒選過就在 `profileMissing` 加「身份」→ 首頁／「我」頁自動彈出面板，一打開先是選身份畫面（不預先勾任何一個）；沒選就按儲存會擋下「請先選擇你的身份」。選好按儲存時送 `identityConfirmed: true`（沒改任何欄位也能存），伺服器存好才記時間。**選完後已填過的欄位照常自動帶入**（資料都在會員中心，見上一條「切換身份不清掉資料」）。會員中心暫時查不到時不提醒（不誤報）。代填面板（管理者幫別人改）不會幫對方記「選過」。
- **審核膠囊位置（杜杜龍 2026-12-14）**：「通過／審核中」小膠囊一律貼在欄位外框上緣、**欄名的正上方（左邊）**，不再放右邊、也不再擠在欄名那一列（`FieldBox` 的 `tagOnEdge`）。

### 三種身份的必填規則、身份列置頂、朋友介紹關聯詞（杜杜龍 2026-12-14）
- **安麗事業經營者**：所有欄位必填，**職業/職稱也必填**（前端 `memberMissing`、伺服器 `profileGaps` 一起改，伺服器缺職稱回「職業/職稱」）。
- **非安麗會員**：所有欄位選填（真實姓名、怎麼找到 App、職業/職稱都標「（選填）」）；伺服器對 Amway 沒開的會員不回任何缺漏（只保留「身份」還沒重選的提醒）。
- **安麗會員消費者**：隱藏「系統」「中心」（`identity-keys.ts` 的 `NEWCOMER_KEYS` 不再送這兩欄、伺服器也不提醒）；「安麗基本資料」只剩加入年份一整列。
- **身份列永遠置頂**：會員資料面板最上面的「身份＋重選身份」往下滑也黏在面板頂端（網頁 `position: sticky`，外層白底蓋住捲過去的欄位）。
- **「哪一位朋友介紹？」關聯詞**（`core/upline-hints.ts` 的 `friendHints`，打字才查）來源：①已註冊會員＋別人填過的介紹朋友（中央）；②上台者名單（教材上台者、其他分享者、已綁定名字、非會員人名簿本名，含同音字比對）；③會員填過的上手白金、上手鑽石、會後會小組白金領導人（夫妻名字拆開成各自一人）；④用過行動大學的會員暱稱。只回名字，不存資料、不記搜尋字。

### 全站「年資」改稱「等級」（杜杜龍 2026-12-14）
- 畫面上不再出現「年資」：會員資料的「加入年份」選單寫「2025年（等級1）」，最早只到 1959 年（安麗創立那一年）；協助會員表格的欄名「等級」、格子只寫數字（未滿 1 年＝0，和頭像右下角的等級泡泡同一個數字）。程式內部名稱（`years`、`seniorityYears`）不變。

### 「如何得知本App？」標題、方塊再點一次取消（杜杜龍 2026-12-14 晚）
- 會員資料面板的標題「怎麼找到 App？」改名為「**如何得知本App？**」（非安麗會員後面加「（選填）」）。
- 五個方塊：原地再點一次已選的方塊＝取消選取（選項與補充說明一起清空）；必填的身份存檔時照常提醒要選。

### 補充說明三種身份都選填、鎖住時整個表單不能動（杜杜龍 2026-12-14 晚）
- 「如何得知本App？」選了朋友介紹／Line群組後的填寫欄（哪一位朋友介紹？、哪一個line群組看到？）**三種身份都改成選填**，欄位標題後面加「（選填）」；前端 `memberMissing` 不再回 `refDetail`、伺服器 `profileGaps` 只檢查有沒有選選項。**原則：所有選填的欄位標題都要寫出「（選填）」**。
- 會員資料審核通過後預設的淡色鎖住狀態（要按「編輯」才能改）：以前只用 `pointerEvents="none"`，網頁上裡面設了 `auto` 的元件（職稱膠囊的✕、方塊列）仍點得到。現在 `MemberFields` 在 `readOnly` 時蓋一層透明擋板（`StyleSheet.absoluteFill`、`zIndex: 100`），整個表單點、刪、拖都不會穿過去；「如何得知本App？」方塊外框改 `box-none`。

## 邀請連結自動綁定介紹人（杜杜龍 2026-12-15）
- **【永久・不可誤改】不記錄對方的裝置（杜杜龍 2026-12-17 永久撤銷，取代下面所有「裝置 cookie `hg_ivd`、`invite_devices`」的寫法）**：伺服器不發裝置代號 cookie、不存任何裝置識別；程式不再讀寫 `invite_devices`、`invite_clicks.device_id` 一律寫空白，「打開的裝置」統計也拿掉（以前已經記下的舊裝置資料，杜杜龍 2026-12-17 同意永久刪除：migration 0282 刪掉 `invite_devices` 整張表、把 `invite_clicks.device_id` 全部清成空白）。「是誰邀請的」只靠對方自己瀏覽器記住的邀請碼（`hg:invite:ref`），註冊填資料時由畫面帶給伺服器（`referrerFor` 只收邀請碼）。以後不可以再加回任何記錄對方裝置的做法。
- **【2026-12-17 杜杜龍改，取代下面「按任何分享自動加 `?r=`」】全站分享網址預設不帶邀請碼**（教材分享、清單列分享鈕、邀請面板…全部，網址要短）：`shareUrl`／`shareLink` 的 `invite` 預設 false。只有**安麗事業經營者**（`GET /me/invite-code` 的 `business`＝安麗會員且不是消費者）在全站共用的「邀請」面板（`features/invite-button.tsx` 的 `InviteSheet`）看得到大勾選「讓對方與我綁定」＋小字「如果對方要註冊行動大學 App 會員時，安麗相關的欄位系統會自動帶入跟你填的一樣」；勾了，那次面板的 QR Code、網址、複製、分享才加 `?r=邀請碼`。每次打開都是沒勾；永久網址時勾選變灰。還沒填會員編號的人勾的時候才請他填（打開面板不再先問）。對方打開帶 `?r=` 網址之後的流程照下面不變；「我」頁「邀請註冊」的 `/join/邀請碼` 不受影響。「邀請註冊」頁的「邀請成果」＝這位會員所有帶邀請碼的網址合併統計（`/join/…` 與任何 `?r=` 連結都走同一個 `recordInviteVisit`），頁面上有小字說明。**逐連結統計（杜杜龍 2026-12-17）**：`POST /invite/visit` 多收 `path`，每筆點擊記網址（`cleanClickPath` 拿掉 r／t／v／m 參數）、標題（和 LINE 預覽卡同一套，只拿得到公開名稱）、點的人的身份（`amway` 事業經營者／`newcomer` 消費者／`non` 非安麗／`guest` 未登入；migration 0281）；已登入會員也記點擊（不綁裝置、自己點自己不算）。「邀請註冊」頁下方「被打開過的連結」清單：標題可點（跳到那一頁）＋總點擊、三種身份、訪客各幾次。舊紀錄沒有網址，合併成一列、算訪客。
- **邀請碼＝發送者的安麗會員編號，前兩碼是國碼**（例 `TW9475831`，夫妻 `TW9475831-1`／`-2`，和 LINE 儲存櫃同一套 `lockerCodeOf`）。已登入會員按任何分享（`shareUrl`）產生的本站網址，自動加上 `?r=邀請碼`（`lib/invite-link.ts` 的 `withInvite`；外站網址不動）。
- 安麗會員**還沒有會員編號**：按「＋邀請」時先跳「先填會員編號」面板（`useMemberNumberGate` 的 `INVITE_GATE_TEXT`，寫回中央），填好才分享。非安麗會員沒有邀請碼，分享一般網址。
- 對方打開帶 `?r=` 的網址（還沒登入）：前端存 `hg:invite:ref`（只記第一個），並呼叫 `POST /invite/visit`，伺服器發一個 400 天的 HttpOnly 裝置 cookie `hg_ivd`，在 `invite_devices` 記「這台裝置→第一位邀請人」。**第一個邀請人為準**，之後別人的連結不覆蓋。網址上的 `r` 會立刻拿掉。
- 對方之後註冊、第一次填會員資料：若「如何得知本App？」還是空的，`GET /me/invite-referrer` 依裝置 cookie（或本機存的邀請碼）找出邀請人，自動選「朋友介紹」並在名字欄填上**邀請人的真實本名**（`lookupLegalNames`，查不到用行動大學的名字），欄位下方小字「由 X 的邀請連結自動帶入」。**名字可以改**。
- 存檔成功且仍是朋友介紹、名字沒改 → `POST /me/invite-claim`，寫 `invite_claims`（每位會員只認領一次，自己邀自己不算），並通知邀請人（通知類型 `invite`「邀請成功」：「你邀請的朋友加入了」）。
- 程式：後端 `core/invite.ts`、`routes/my.ts` 最後四個網址、migration 0249；前端 `lib/invite-link.ts`、`features/invite-code-sync.tsx`、`profile-prompt.tsx`；測試 `tests/invite-referrer.test.ts`。

### 「我」頁「邀請註冊」（杜杜龍 2026-12-15，取代上面認領的做法）
- 「我」頁宮格新增「邀請註冊」（`me-grid.tsx` 的 `invite`）→ 整頁 `/invite`（`features/invite/invite-page.tsx`）：大大的「分享我的專屬註冊連結」按鈕（系統分享選單）、QR Code、複製網址；四個數字：點擊次數（含最近 30 天）、打開的裝置、註冊人數、填好基本資料；下面是透過連結註冊的名單（頭像、名字、日期、「已填好資料／資料未填完」）。後端 `GET /me/invites`。
- **專屬註冊連結固定不變**：`/join/邀請碼`（`app/join/[code].tsx` 歡迎頁：「X 邀請你加入寰宇行動大學」＋免費註冊／登入＋先逛逛；`GET /invite/info?code=` 只回名字與頭像）。每次打開都記一筆點擊（`invite_clicks`，migration 0250）。
- **永久網址不帶邀請碼**（杜杜龍 2026-12-15「永久網址不需要邀請碼」）：「＋邀請」面板裡的永久網址不加 `?r=`；一般分享網址照舊加。
- 新會員第一次填基本資料：`POST /me/invite-start` 找邀請人並記一筆註冊（立刻通知邀請人「你邀請的朋友註冊了」，點了到 `/invite`），回傳邀請人的系統、中心、上手白金、上手鑽石；畫面把空的欄位預先填上（**都可以改**），「如何得知本App？」自動選朋友介紹＋邀請人本名。三種身份照舊讓會員自己選。
- **點擊明細表（杜杜龍 2026-12-17）**：「邀請註冊」頁在「被打開過的連結」下面多一張表「點擊明細」＝每一次點擊各一列（時間｜標題｜身份，最近 200 筆、新的在上），網址一律顯示成標題、點了跳到那一頁；`inviteStats` 的 `recent`。
- **綁定帶入的欄位加「會後會小組白金」（杜杜龍 2026-12-17）**：`inviterFields` 多回 `amg`（`lookupAfterMeeting`），畫面預填、存檔補寫都比照另外四欄。專屬註冊連結 `/join/邀請碼` 與邀請面板勾「讓對方與我綁定」是同一個作用。帶入的是邀請人**當下最新**的內容（每次都即時向會員中心讀，不存副本）；新人資料填完之後就不再同步，已註冊的會員不會被改。中心沒改＝中央直接通過（下一條）。
- 存檔帶 `invite: true`：畫面沒送到的這四欄（例如選了非安麗會員、欄位被藏起來）由伺服器補寫進中央（中央是空的才寫）。存好後 `invite_claims.done_at` 記完成，之後不再預填。
- **中心「和邀請人相同就免審核」已接上（串接指令 2026-12-15.3，三、27、檢查清單 82；`INTEGRATED_VERSION` 2026-12-15.3）**：新會員存中心時，伺服器查 `invite_claims` 找到邀請人、且資料還沒填完（`done_at` 是空的），就在 `PUT …/fields/education_center` 帶 `referrer_member_id`（`centralWriteField` 第四個參數；不相信前端、不看網址參數）。通不通過由中央判斷，畫面一律照回應的 `status`（approved＝已通過、pending＝審核中），不可自己先顯示已通過。資料填完後就不再帶。
- 程式：後端 `core/invite.ts`（`inviteStats`、`inviterFields`）、`routes/my.ts`；前端 `features/invite/invite-page.tsx`、`app/invite.tsx`、`app/join/[code].tsx`、`lib/invite-link.ts`（`rememberInvite`）、`profile-prompt.tsx`。
## 上方浮動「安裝」橫幅＋安裝後第一次開啟請開通知（杜杜龍 2026-12-15）
- 照 Chrome 安裝網頁 App 的橫幅做（`packages/ui/src/ui/install-banner.tsx` 的 `InstallBanner`，只掛在 `apps/mobile/app/_layout.tsx` 一處）：App 圖示（`/icon-192.png`）＋「安裝 寰宇行動大學」＋網址＋右邊「安裝」，整條都可以按。
- 手機、平板網頁還沒安裝時，**每換一個頁面就從上方滑下來**，停 10 秒自動收起（`SHOW_MS`），也可以手動往上、往左或往右滑掉（杜杜龍 2026-12-15；只收起這一頁），換頁再出現，直到安裝為止；已安裝、App 內建瀏覽器（另有紅色警示條）、電腦都不顯示。浮在畫面上、不推擠內容。
- 按「安裝」：Android 一鍵跳出系統安裝視窗；iPhone／iPad 或等不到系統視窗時，顯示「加入主畫面」教學（與首頁安裝邀請卡共用 `install-card.tsx` 的 `InstallSteps`、`tryInstall`）。
- **iPhone／iPad 的「加入主畫面」教學改成圖解輪播（杜杜龍 2026-12-15 選定：版本二「輪播」形式＋版本三「時間軸」內容；2026-12-16：標題「手動操作教學三步驟」、所有文字置中超大字（iPad 寬畫面再大一級）、拿掉最下面「上一步／下一步／我知道了」按鈕（換頁只靠左右滑或點時間軸數字）、每頁插圖下方淡綠膠囊「👈 向左滑，看下一步」（箭頭來回晃動，最後一頁不顯示）、拿掉最下方灰色小字備註）**：`InstallSteps` 在 iOS 改用 `IosCarousel`：上方 1—2—3—✓ 時間軸（走過實心深綠、點數字直接跳）、一次一頁可左右滑或按「上一步／下一步」，第 4 頁「完成！主畫面出現圖示」，最後一頁按「我知道了」。插圖在 `install-illustrations.web.tsx`（依 iOS 26 Safari 真實畫面簡化；iPhone＝右下「⋯」→「分享」、iPad＝網址列右邊分享鈕；網址與圖示取自目前網站，行動大學與繳作業系統共用），最寬 420、平板置中不放大。Android 維持文字三步驟。
- 安裝後第一次從主畫面圖示開啟（`isStandalone()`）、已登入、這台還沒開通知：自動彈出「開啟手機通知」面板（`features/notices/first-open-push.tsx`），按「開啟通知」才向手機要權限（手機規定要使用者按一下才能問）。每台裝置只自動問一次（`first-open-push:asked`）；訪客要等登入後第一次才問（推播要綁會員）。
- **一次性：全部設成系統「寰宇」（杜杜龍 2026-12-15「只有這一次才這麼做，之後註冊的會員就照規則判斷」）**：上台者管理頁最上面 `HgSystemOnceCard`（只有超級管理員本人），按「開始」打字輸入 ok → `POST /admin/sharers/hg-system-once`（`core/hg-system-once.ts`）：用超級管理員本人的 Token，全部已註冊會員（`assist/members` 全部頁＋本人）用代改把 `education_system` 改成會員中心的寰宇系統名稱（2026-12-16 起用超級管理員本人會員資料的 `hglobal_systems` 第一個；讀不到就停下、不改任何資料），全部人名簿上台者用 `PUT /v1/people/{id}` 改；原本就是的跳過。改之前每個人原值存在 `ui_settings.hg_system_once_backup`；結果存在 `hg_system_once`，做過就不能再做（卡片只顯示結果）。會員「身份」（安麗／非安麗）不在這次範圍，仍只有本人能改。

### 人名欄位的同音字／錯字建議（杜杜龍 2026-12-15 選方案 A：不用 AI；兩個字的名字不容許差一字）
- **規則唯一一份**：`apps/launch/src/phonetic-search.ts` 的 `nameTypoMatch(打的字, 名字)`（測試 `tests/name-typo.test.ts`）。字數相同、都是中文，且 ①每個字讀音都一樣（近音視為相同：ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄣㄥ，不分聲調）＝同音字（陳太榮→陳泰榮），或 ②3 個字以上只有 1 個字寫錯、其他字一字不差（增采婕→曾采婕）。**兩個字的名字只認同音字，不認差一字**。刻意不用「讀音差一個音節」：2026-12-13 杜杜龍指示打「陳怡傑」不可跳出陳宜觀、曾采婕。
- **怎麼找候選名字**：會員中心詞庫只能用字面查，所以用打的每一個中文字（最多 4 個）各問一次，再用 `nameTypoMatch` 篩（`core/upline-hints.ts` 的 `centralTypoHints`；夫妻「甲、乙」任一位符合就列整筆，朋友介紹只列那一位）。字面符合的少於 5 個（`TYPO_BELOW`）才另外找，避免每打一個字都多問好幾次。同音字／錯字的排在字面符合的後面。
- **套用的欄位**：上手白金、上手鑽石、會後會小組白金領導人（`GET /me/vocab`；會員資料面板、至尊模式頁、超級管理員代改資料、設定 › 審核人員都走這支）；「你是指 X 嗎？」（`GET /me/vocab/near`：只差空白全半形、3 字以上差一字、同音字）；哪一位朋友介紹（`friendHints`，另比對本站會員暱稱）；教材上台者（`sharerNameHints`，比對名字與人名簿本名，取代 2026-12-10 的「讀音差一個音節」）；夫妻管理名字欄（`GET /assist/couples/people`）。前端不再用字面過濾這些欄位的建議（伺服器已篩好）。
- **全站統一：關聯詞只列「有關聯」的名字（杜杜龍 2026-12-15）**：曾發生打「陳太容」朋友介紹跳出小太陽咖咖爸、陳宜觀、陳信德（會員中心字面查單一個字＋舊的「讀音相近」判斷都會帶出不相關的名字）。現在全站共用三個判斷，都在 `phonetic-search.ts`，不可另寫：
  - `nameRelated(打的字, 名字)`：**名字裡有打的字**（去空白、全半形統一）**或** `nameTypoMatch`（同音字／錯字）。所有關聯詞清單最後都用它篩一次（朋友介紹、上手、夫妻、上台者），字面符合的排前面。
  - 〔2026-12-15 補〕**打到一半的同音字也算**（杜杜龍回報打兩個字「陳太」關聯詞完全不見）：`nameSoundPart`——打的 2 個字以上，每個字依序和名字裡連續同樣字數的讀音都一樣（陳太→陳泰榮、太容→陳泰榮）；已併進 `nameRelated`，向會員中心逐字查回來的候選、本站會員名字、上台者、夫妻也都用 `nameRelated` 篩。只有一個字讀音一樣（陳太→小太陽）仍不算；判斷同一人不同寫法（`nameVariant`）不放寬。前端 `soundsHit` 同步。
  - 〔2026-12-15 補〕**設定 › 人名關聯規則**（`app/admin/name-rules.tsx`，超級管理員；權限總表 `admin/name-rules`）：上半部只能看（自動判斷的四種規則、不會列出的、用在哪些欄位，文字只寫在這一頁的 `RULES`／`NOT`／`WHERE`，改規則時要一起改）；下半部「特殊關聯詞」可以改：一行一組、名字用＝隔開（共用 `synonyms.ts` 的解析），存在 `ui_settings` 的 `name_aliases`（`core/name-aliases.ts`，記憶體快取 60 秒；`GET/PUT /admin/name-aliases`）。打的字和同一組任何一個名字 `nameRelated` 就把同一組的其他名字列在關聯詞最前面：朋友介紹（`friendHints`）、上台者（`sharerNameHints`）、上手白金／上手鑽石／會後會（`/me/vocab`：每個名字先到會員中心查字面符合的整筆寫法，查不到就列名字本身）。第一組由杜杜龍指定：王老師 = 王儷凱 = Tracy = 王淑貞 = Tracy Wang。
  - `nameVariant(甲, 乙)`：判斷兩個名字是不是「同一人的不同寫法」：只差空白全半形、同音字、3 字以上錯 1 字、3 字以上多打或少打 1 字。用在「你是指 X 嗎？」（`/me/vocab/near`）與合併人名（`core/name-merge.ts` 的 `findMergePairs`）。
  - `nameSoundMatch`：改成**整個名字每個音節都一樣**才算（不再接受讀音只差一個音節或只打一部分）；前端人物清單搜尋、設定 › 上台者管理搜尋用 `name-sound.ts` 的 `soundsHit`，同樣是整名同音，或 3 字以上錯 1 字。

## 會員編號新規則（串接指令 2026-12-15.1／.2，三、26、檢查清單 80、81；`INTEGRATED_VERSION` 已升到 2026-12-15.2）
- **三種身分**（中央 `member_number.identity`）：安麗事業經營者＝一定要本人輸入編號；安麗會員消費者＝可以輸入，也可以勾「我不知道我的會員編號」改用系統自動編號；非安麗會員＝系統自動編號，不可改、沒有輸入欄、任何畫面都不顯示。
- **有沒有可用的編號**：`CentralProfileView.memberNumber` 有值（本人輸入的）或 `numberAuto` 為 true。兩個都沒有＝還沒輸入，那組系統隨機編號**不可以拿來用或顯示**（`memberNumberOf` 回 null、邀請碼 `needNumber`）。
- **系統自動編號（auto）只能用在網址與內部代碼**，不可顯示成文字、不提供修改欄位：`numberShown()` 一律回空白；儲存櫃的編號確認關卡遇到 auto 直接放行（不顯示編號）。
- **關卡**（沒有可用編號時先請他輸入並寫回中央）：我的最愛分享、邀請（`useMemberNumberGate`，`features/my-lists/member-number-gate.tsx`）、儲存櫃（`LockerNumberGate`）。消費者的面板多一個勾選 `NUMBER_UNKNOWN_LABEL`（`PUT /me/number-unknown` → 中央 `fields/number_unknown`）；事業經營者沒有。邀請連結：非安麗會員與勾了不知道編號的消費者也有專屬連結（用系統自動編號當網址代碼）。
- **輸入檢查唯一一份 `memberNumberError()`**：只能數字、不可 0 開頭、**沒有位數限制**（上限 20 碼）；其餘原因直接顯示中央回的訊息。網址代碼的格式判斷也放寬到 20 碼。
- LINE 綁定一律按連結（見 line-locker.md）。繳作業系統沒有用到會員編號，這一項不適用。

## 同一部裝置只登入一次、更新絕不登出（串接指令 2026-12-15.4～.6，三、28、檢查清單 83；杜杜龍 2026-12-15；`INTEGRATED_VERSION`＝2026-12-15.6）
- **起因**：王儷凱的手機被登出、又要重新綁 Google。中央已改成長期憑證（refresh）不再每次換新、也不再因「舊憑證被重複用」整批作廢；我們這邊配合下面四件事。
- **① 換新憑證**（`apps/mobile/src/api/central.ts`）：`refresh()` 回來的憑證照存（有回新的就存新的）；網路錯誤、忙碌、伺服器錯誤一律保持已登入。**清除登入只有一個函式 `clearCentral(reason)`，理由只能是 `"signout"`（會員自己按登出、刪帳號、切換測試身分）或 `"invalid_refresh"`（會員中心明確回 401 `invalid_refresh`，只能在 `refresh()` 裡）**。帳號停用、單一登入查不到（`sso_none`）、App 端單一登入檢查失敗都**不再**清除登入。跨分頁的換發鎖已拿掉（中央不再換新，同時換發不會互相作廢）。
- **② 主畫面 App 裝好打開就是已登入**：已登入、網頁（不是主畫面 App）時，`features/login/install-manifest.tsx` 向中央要一張「安裝用」一次性通行證（`POST /v1/auth/transfer`，purpose install、24 小時），把網頁的 manifest 連結改成 `/manifest.webmanifest?t=通行證`；Worker（`apps/launch/src/worker.ts`）回傳同一份 manifest，只把 `start_url` 改成 `/?t=通行證`（不快取）。主畫面 App 第一次開啟時 `state/session.tsx` 先 `redeemTransferFromUrl()`（`POST /v1/auth/transfer/redeem`）換成登入、再把網址上的 `t` 拿掉。通行證不可以寫進日誌、分析工具或錯誤回報。
- **③ ~~快速登入（Face ID／指紋）~~ 已永久移除（杜杜龍 2026-12-22）**：建立畫面、登入按鈕、設定頁那一列、程式全部刪除，**不可以加回來**，會員中心串接指令裡「通行金鑰（快速登入）」那一段行動大學不採用（登入後本來就永久維持）。原因：整頁強制畫面關不掉、沒註冊的人按了會卡住。登入方式只有 LINE、Apple、Google。`InstallManifest` 仍掛在 `app/_layout.tsx`。
- **④ 部署前兩道自動檢查（`safe-deploy.mjs`、`preview-deploy.mjs` 打包後都會跑，沒過就不部署）**：
  - `apps/mobile/scripts/check-login-clear.mjs`（也在 mobile `typecheck` 裡）：程式裡呼叫 `clearCentral` 的地方只能是 `signout`／`invalid_refresh`，不可以直接刪登入憑證的鍵、不可以清空整個 localStorage。
  - `apps/launch/scripts/login-persist-check.mjs`：用剛打包的新版網頁開本機網站，瀏覽器先放好「上一版存下來的登入資料」（鍵名固定），假造會員中心：① 正常換發 ② 會員中心與本站都忙碌 → 都必須仍是已登入（「我」頁有「登出」、沒有「尚未登入」）；③ 會員中心回 401 `invalid_refresh` → 必須變成未登入。除了 `/api/v2/me`，其他網址一律回「忙碌」，只測登入狀態。除錯時加 `DEBUG_LOGIN_CHECK=1` 會印出畫面文字與頁面錯誤。
- **實機測試**：AI 的雲端環境沒有 iPhone／Android，主畫面 App 帶登入要杜杜龍用真手機測。
- **繳作業系統（`apps/homework-app/src/central/auth.ts`）還沒跟進**，下次要照同樣四件事做。

### 【永久】iPhone 主畫面 App 帶著登入（杜杜龍 2026-12-19 回報「安裝到桌面後一直要重新登入」）
- **查到的原因（正式站日誌）**：iPhone 只在網頁「載入當下」讀 manifest；原本登入後才用程式把 manifest 換成 `?t=通行證`，iPhone 不會再讀（7 天內 iPhone 讀 `?t=` manifest 的次數＝0，Android／電腦正常），所以 iPhone 主畫面 App 的起始網址從來沒有通行證，**每次加到主畫面（或刪掉重加）打開都是未登入**；主畫面 App、Safari、LINE 內建瀏覽器的儲存空間彼此分開，各要登入一次。會員中心沒有問題（iPhone 換發憑證都成功），不必改中央。
- **做法**：`refreshInstallPass()`（`api/central.ts`）每次拿到新通行證就存進 localStorage `hglobal.learn.install-pass`（{code, at}，鍵名不可改）；網頁開頭的小程式 `hg-mf`（`apps/launch/scripts/embed-static.mjs`，取代原本固定的 `<link rel="manifest">`）在 iPhone 讀 manifest 之前就產生 manifest 連結，20 小時內的通行證直接帶上 `?t=`。主畫面 App 本身不帶。Google 登入完成、整頁跳去會員中心前（`webSsoAdopt`）先拿一張存好，登入後第一次載入就帶著。Android／電腦照舊另外立刻換網址（`InstallManifest`）。
- 登出（`clearCentral`）時一併刪掉這張通行證。不可以把通行證寫進網址列、分享連結或其他儲存。
- 測試：手機 Safari 用 Google 登入（用 Face ID 登入的先重新整理一次）→ 加入主畫面 → 打開主畫面 App 應該直接是已登入。

## 是不是寰宇由中央直接回答（串接指令 2026-12-16.1，三、29、檢查清單 84；杜杜龍 2026-12-16；`INTEGRATED_VERSION`＝2026-12-16.1）
- 中央 members/lookup 新欄位 `hglobal`（true／false／null）與 `identity`、`/v1/people` 每人的 `hglobal`；行動大學不再自己用身份／中心／系統判斷。存在 `member_hglobal`（migration 0257），更新方式與相簿用法見 `covers-media.md`「人物封面照只列寰宇的人」。中央已替 learn 勾好 hglobal、identity 欄位。
- **已安裝 App 的手機，程式更新期間重新整理不再跳安裝橫幅（杜杜龍 2026-12-16）**：原因是更新期間瀏覽器問不到「有沒有安裝」就當成沒裝。`lib/install-app.ts`：①確認過已安裝（瀏覽器回答有、裝好當下、從 App 本身開啟）就在這台手機存 `localStorage` 的 `hg_app_installed`，之後一律當已安裝；只有瀏覽器真的送出可以安裝的事件（＝已解除安裝）才清掉。②瀏覽器還沒回答前不顯示橫幅（最多等 2.5 秒）。這個記號不是登入資料，和登入永久維持無關，也不可拿來清其他儲存。

## 設定 › 人名簿（杜杜龍 2026-12-16）
- **用途**：所有上台者、上手（還不是會員的人）的基本資料與大頭照集中管理。資料正本仍在中央人名簿，這一頁只是管理窗口，不另存一份；會員的資料以會員中心為準（點會員那一列＝代填會員資料面板）。只有超級管理員（權限總表 `admin/people-book` 固定 locked，因為寫入要超級管理員本人的 Token）。
- **清單**＝`GET /admin/people-book`（中央人名簿全部的人，`allPeople` 快取 10 分鐘，寫入後清掉）＋`GET /admin/sharers`（教材數、大頭照、綁定）在畫面上合併：名字或其他寫法對得上算同一人；分享者不在人名簿的列「不在人名簿」，已綁定會員的列「會員」。
- **搜尋**：名字、其他寫法、真實姓名、會員名字、職稱、中心；同音字與錯字照全站人名規則（`name-sound.ts`）。**篩選膠囊**：全部、缺大頭照、缺職稱、非寰宇（人名簿說不是寰宇或不知道）、不在人名簿、會員，膠囊上帶人數。
- **編輯**：點一列＝同一個基本資料面板 `SharerDefaultsSheet`（寫中央）；點頭像＝大頭照（`PersonPhotoEditor`，人物封面照存行動大學）。右下角＋＝新增人物（先打名字，已經有就直接打開）。
- **試算表**：匯出 CSV（`features/people-book/csv.ts`，中文標題，第一欄名字）；匯入 `POST /admin/people-book/import`（一次最多 200 筆，畫面自動分批）：已在人名簿的只改有填的欄位、**空白＝不改**、其他寫法是「加上」不是取代、獎銜可填名稱或代碼、已綁定會員的跳過、同名重複只處理第一筆；結果面板列出新增／更新／沒有變／跳過／失敗與原因。
- **中央也做同樣的頁面**：給中央 AI 的指令在 `docs/central-request-people-admin.md`（杜杜龍 2026-12-16 同意，含建議中央新增大頭照欄位）。

## 三張一次性搬家卡已永久刪除（杜杜龍 2026-12-16「全部一次開發執行到位」整併 A）
- 「非會員人名簿（搬家）」（`people-migrate.tsx`、`/admin/sharers/people-migration`、`people-import`、`people-clear-local`）、「全部設成系統寰宇」（`hg-system-once`）、「不在人名簿的上台者搬進人名簿」（`import-rest`）三張卡片與後端網址、`core/hg-system-once.ts`、`core/people-import-rest.ts` 都已刪除：三件事都已做完（`ui_settings` 的 `people_migration`、`hg_system_once`、`people_import_rest` 留作紀錄，本地 `sharer_defaults` 已清空 0 筆）。上面相關段落只剩歷史參考。
- `peopleMigration()`（讀 `people_migration` 紀錄）保留，職稱同步仍用它判斷「搬家已完成」。

## 孤兒審核通知（中央串接指令 2026-12-19.1、檢查清單 88；杜杜龍 2026-12-19）
- 同中心沒有審核員也沒有會長、申請沒有實際中心、或系統不是寰宇＝孤兒審核：中央通知所有總部秘書＋所有超級管理員（同一人只通知一次）；任何一位處理後，所有人的「等待審核」通知由中央標成已完成；重送、取消、夫妻同步、後台調整讓舊申請失效時也一樣。
- 行動大學已符合，不必改程式：待審列表一律即時讀中央 `GET /v1/eligibility/reviews`（`/central-reviews`），不存待審副本、不自己判斷誰該收到、不自己補發審核通知；只過濾掉「自己提出的申請」（獎銜、教育中心不能自己審自己；課程報名可以，見 chat.md 2026-12-22）。`review_log` 的 pending 列只用來對應處理後的紀錄，不會顯示成待辦。
- 多位審核人員同步：伺服器看審核紀錄有變動就不用 60 秒快取；聊天「系統」頁開著時每 8 秒自動更新（2026-12-19）。在中央直接被取代或取消的申請，最晚 60 秒內從列表消失。

## 【待開發・杜杜龍 2026-12-20 需求，先記憶、還不要做】新註冊方式與「會員帳號合併」後台頁
- **前提**：會員中心要先加上 Apple 登入與 LINE 登入（連同現有 Google，共三種）。要改中央會員系統，動工前要先經杜杜龍同意，並寫好給中央 AI 的指令。三種登入都做完以後，才做下面這一頁。
- **為什麼需要**：同一個人可能用不同方式登入（例如先用 Google、後來改用 LINE 或 Apple），變成兩個帳號。
- **後台設定頁「會員帳號合併」**，由杜杜龍手動決定要不要合併：
  1. **自動跳出合併建議**：名字（本名）或暱稱相同、相似的帳號，自動列成「建議合併」，一筆一筆讓管理員按同意或不同意。
  2. **按下合併**：把不同帳號的內容全部合在一起，**包含 Line雲端頻道（儲存櫃）上傳的檔案**，還有報名紀錄、學習進度、我的最愛、留言等所有以會員為鍵的資料。動工時要盤點全部以 member_sub 為鍵的資料表，一張都不能漏。
  3. **欄位衝突**：兩個帳號都填過會員基本資料、而且內容不同時，跳出視窗，一個欄位一列，讓管理員自己決定每個欄位要用哪一個帳號的內容。
- **做法一律沿用「分享者與會員綁定」那一套共用模組，不可另做新的做法或補丁**（杜杜龍明確指示）：
  - 頁面：比照 `apps/mobile/app/admin/sharers.tsx`，包括「自動比對建議（N）」、逐筆確認、統計方塊、搜尋框（`SuggestField`／`SuggestList`）、`SegmentTabs` 分頁。
  - 相似名字判斷：`features/sharers/name-sound.tsx`。
  - 欄位衝突逐欄選擇：`features/sharers/bind-compare.tsx` 的 `useBindFlow`。這個模組本來就是一個欄位一列、各自勾選保留哪一邊；要擴充它，不要另寫。
  - 頭像：`PersonAvatar`。
  - 合併不能復原：一律用 `confirmDanger()`，要打字輸入 ok。
  - 這一頁放進設定頁功能總表 `features/settings/menu.ts`，並登記權限總表 `PERM_PAGES`；建議和「人名簿／分享者綁定」放在同一組分頁。
- 會員帳號本身的合併（登入方式掛到同一個會員）在中央會員系統做；行動大學負責把自己資料庫裡的內容搬到保留下來的那個帳號。

## 串接指令 2026-12-20.3：登入永久保留（三、30／三、31，檢查清單 89、90）
- 網頁版呼叫中央 `/v1/auth/` 開頭的網址一律帶 Cookie（`central()` 裡的 `authCookie`），其他網址不帶；手機 App 不變。
- 本機沒有登入憑證時，先在背景 `POST /v1/auth/sso/restore`（`webRestore()`）：中央記得就直接登入、不離開頁面；中央說沒有就顯示未登入；**只有連不上才**退回舊的整頁 `/auth/sso/check`，兩者不同時做。
- 換發憑證收到 401 `invalid_refresh` 時，清除前先試一次 restore，成功就繼續登入。連不上（網路、逾時、5xx、429）一律保留登入。
- 長期憑證另外存一份在 IndexedDB（`hglobal-learn-keep`），localStorage 被清掉時從那裡放回；只有 `clearCentral` 會兩邊一起清。開機時呼叫 `navigator.storage.persist()`。
- 登入、restore、共用登入交換都帶 `device_label`（`deviceLabelWeb()`：「iPhone Safari」「Android 主畫面 App」「iPhone LINE 內建瀏覽器」…）。
- 登出只呼叫 `POST /v1/auth/logout(-all)`（帶 Cookie），不再整頁跳去 `/auth/sso/logout`。
- 帳號合併（2026-12-20.2）：換 Token 的回應帶 `member_id`，和本機記的（`hglobal.learn.member-id`）不同就 `onCentralMemberChanged` → 重新讀會員資料，不登出。

## 串接指令 2026-12-20.1：LINE／Apple 登入、連結登入方式、會員帳號合併（三、30，檢查清單 89；杜杜龍 2026-12-20「一次到位全部完成」）
- **登入按鈕**：登入畫面每次讀 `GET /v1/auth/providers`（`authProviders()`，快取 5 分鐘），只顯示中央列出的；Google 以外的按鈕在 `features/login/identities.tsx` 的 `OtherProviderButtons`。中央還沒開通 LINE／Apple 時只有 Google，畫面和以前一樣，**開通後不用改程式就會出現**。
- 三種登入方式同一套流程：`signInWith(provider)` → `/auth/{provider}/start` → 回到 App → `POST /v1/auth/{provider}`（id_token 原樣送回、不解析）。手機 App 回傳網址 `learn://auth/{provider}`（`app/auth/line.tsx`、`apple.tsx`）。回應 `linked:true` 時顯示「已連結到你原本的帳號」。上次用哪一種記在 `hglobal.learn.last-provider`（不是登入憑證）。App 不自己接 LINE／Apple。
- **連結登入方式**：設定 › 帳號 ›「登入方式」（`IdentitySettingRow`）。`listIdentities`／`linkIdentity`（先拿 link-code）／`unlinkIdentity`；`identity_in_use` 顯示「這個帳號已經是另一位會員的登入方式，請聯絡管理員合併」；只剩一種時取消連結灰色不能按並說明。
- **會員帳號合併頁**：設定 › 人名簿 ›「會員帳號合併」（`app/admin/account-merge.tsx`，固定只有超級管理員，用本人的登入呼叫中央 `/v1/members/merge-suggestions`、`merge-preview`、`merge`）。**照「分享者與會員綁定」同一套模組、不可另做**：`PersonAvatar`、`SuggestField`／`SuggestList`、`name-sound`、逐欄比對 `CompareRows`（從 `bind-compare.tsx` 抽出來，綁定比對與帳號合併共用）、`confirmDanger`（打字 ok）。中央不比同音字，行動大學用全站人名規則補建議（`POST /admin/account-merge/related`，只比對不存）。中央回 blockers 時顯示原因並可改成保留另一個。
- **改成「合併綁定」、不再二選一（杜杜龍 2026-12-22：兩個都要保留，不要只能選一個刪掉另一個）**：每一組只有一顆「合併綁定」按鈕（手動挑的兩個帳號也一樣），不再顯示兩顆「保留這個」。程式自動以先註冊的帳號當主帳號（會員編號不變）；中央回 blockers（例如另一個有夫妻綁定）時自動換另一個當主帳號再試，兩個方向都不行才顯示原因。畫面文字一律說「兩種登入方式都保留、資料合在一起」，比對面板兩邊用登入方式（Google／Apple／LINE）標示，不寫「被併掉／保留」。中央的做法不變（另一個帳號的登入方式、資料全部歸到主帳號，那個人不用重新登入）。
- **「不是同一個人，不再提醒」永久記住（杜杜龍 2026-12-22：按過還每次重複出現）**：按了把這兩個會員編號（不存名字）記進 `ui_settings` 的 `account_merge_skipped`（`POST /admin/account-merge/skip`，超級管理員），`POST /admin/account-merge/related` 一起回 `skipped`，畫面把中央建議與同音字建議裡這些組合都拿掉；之後再也不會出現（手動挑兩個帳號仍可合併）。
- **合併後搬資料**（`apps/launch/src/core/member-merge.ts`）：收到事件 `member.merged`（kept、dropped）就把行動大學與聊天資料庫裡 dropped 的資料換成 kept。做法是執行時掃每一張表「存會員編號的欄位」（名稱以 `sub` 結尾、以 `_by` 結尾，另加 `owner_key`、`target_owner`），**新增資料表不用回來改**；欄位取別的名字才要加進 `EXTRA`。兩邊都有的留 kept 那一筆（觀看進度取多的；雲頻道檔案全部留下、分享編號撞號的清掉被併掉那邊的）。可重複執行。操作紀錄（audit_log）不改。
- **補抓**：排程每小時用服務 Token 呼叫 `GET /v1/apps/learn/members/merged?since=`（進度記在 `member_merge_state`），並把最近 3 天的合併再搬一次（合併後舊憑證最多還能用 15 分鐘）。紀錄在 `member_merges`（只記誰併進誰）。
- 聊天（杜杜龍 2026-12-20「合併成同一個對話，依照時間合併在一起」）：兩個帳號都和同一個人聊過，合併後只剩一個對話，兩段訊息依時間重新排序（回覆引用、已讀位置、未讀數、釘選一起換算）；只有被併掉帳號聊過的整個對話改到保留帳號名下；兩個帳號彼此的對話從清單拿掉。程式在 `core/chat-merge.ts`（通用搬家之前做；房間合併沒成功就先不動聊天資料庫，每小時補做時再試），房間動作 `dump`／`rename`／`absorb` 在 `core/chat-room-core.ts`，舊房間原封不動保留（訊息永久不刪）。
- 已知限制：通知連結裡若帶舊會員編號不會改。LINE 登入自動綁定雲頻道已做（2026-12-20，見 line-locker.md；王儷凱永遠略過）。
- 檢查清單 88（孤兒審核通知，2026-12-19.1）：已符合——審核列表用會員本人的 Token 即時讀中央（`central-staff.ts`），行動大學不過濾身分、不補發通知。
## 頭像上的小獎章不可以太巨大（杜杜龍 2026-12-20）
- 選「2016 版」時橢圓獎章的 display 是 58，疊在聊天頭像（和留言板頭像）上比銅章大很多。`features/rank-badge.tsx` 的 `capOverlayBadgeWidth(寬, 基準, art)`：獎章本身最寬不超過基準（聊天＝頭像的 48%、留言板 26／回覆 22），只縮小超過的；實拍版、平面版、銅章原本的大小不變。聊天 `chatBadgeWidth`、留言板都用它，新增「疊在頭像上的獎章」一律也要用它。「我」頁抬頭、人物清單等獎章欄位照舊（2016 版 58）。
## 註冊流程簡化第一階段（杜杜龍 2026-12-20，取代以前所有「基本資料面板自動彈出」的時機規則）
- **只有進「我」頁才自動彈出「完善個人資料」**：首頁、設定頁不再自動彈出（`useProfileGate(member, false)`，只保留點名片手動打開）。必填欄位沒填完，**每次點進「我」頁都再彈一次**（`features/profile-gate.tsx`）。
- **剛註冊／剛登入完成的那一刻不彈**：`api/central.ts` 的 `justSignedIn()`（登入完成後 15 秒內為真），`useProfileGate` 與至尊模式的 `useProfileRedirect` 都先看它；之後會員自己再點進「我」頁才提醒。至尊模式仍是每次開 App 第一次進「我」頁帶到模式頁一次（每次都帶會讓「我」頁永遠進不去）。
- **表單維持一頁全部顯示**（杜杜龍明確不要分段、不要「需要時才問」），關閉鈕文字改成「**下次再填**」。「我」頁的資料完成度進度圈不做（杜杜龍取消）。
- **Email 欄位**（放在真實姓名下面，`member-fields.tsx` 的 `EmailField`，會員自己的面板才有，代填面板不顯示）：
  - 系統已經拿到真的 Email（已存的聯絡信箱，或 Google 登入信箱）→ 反灰顯示，按右邊「修改」才能改。
  - 還沒拿到（Apple 隱藏信箱 `@privaterelay.appleid.com`、LINE 沒給 Email）→ 直接顯示「請輸入 Email」輸入框。
  - **安麗事業經營者必填**（欄名「Email」），安麗會員消費者、非安麗會員選填（欄名「Email（選填）」）；有填但格式錯的三種身份都擋下。
  - 打錯常見網域（gmial.com、gmail.con…）下面出現「你是不是要輸入 …？」，點一下改好。
  - 判斷規則前後端共用 `apps/launch/src/contract/email.ts`（`realEmail`、`emailFormatOk`、`emailTypoHint`）；後端 `profileGaps` 對安麗事業經營者多一項「Email」，和畫面的 `memberMissing({ email })` 一致。Email 三種身份都可以送出（`identity-keys.ts`）。
- **第二階段（2026-12-20 已依中央串接指令 2026-12-20.3 做完，見本檔「12-20.3」段落；以下保留原本的規劃）**：LINE 登入、Apple 登入、登入方式連結、帳號合併。要給中央的指令在 `docs/central-request-multi-login.md`（杜杜龍 2026-12-20 已拿去轉貼）。中央的串接指令出現新版本、`GET /v1/auth/providers` 列出 line／apple 後，行動大學再做：
  1. 登入按鈕依裝置排順序（在 LINE 裡：LINE 第一；iPhone／iPad／Mac：Apple 第一；安卓與電腦：LINE 第一），其他收進「其他登入方式」；記住上次用哪一種並標示「你上次用這個登入」；至尊模式只放一顆大按鈕。
  2. 在 LINE 內建瀏覽器有 LINE 登入可用時，不再要求換瀏覽器（`packages/ui/src/lib/in-app-browser.ts`）。【2026-12-23 杜杜龍改為一律顯示引導頁、請使用者換瀏覽器，這一項不做】
  3. LINE 登入的會員用 `GET /v1/me/identities` 的 LINE userId 自動綁定 Line雲端頻道，不用輸入綁定碼；歡迎訊息只發一次。
  4. 「我 › 帳號設定 › 連結登入方式」；舊會員下次登入時問一次要不要加上 LINE／Apple（按「不用」就永遠不再問）。
  5. 後台「會員帳號合併」頁（見本檔上方【待開發】段落），收到中央 webhook `member.merged` 時把本地資料搬到留下的帳號。

## 登入面板重新排版（杜杜龍 2026-12-21「登入 UI 排版亂七八糟」）
- 未登入時設定頁最上面只有一塊 `features/login/login-panel.tsx` 的 `LoginPanel`：寰宇 logo＋「寰宇行動大學」彩色漸變標題（和首頁同一個共用元件 `BrandTitle`，不另做）→ 一張卡片「登入／註冊」→ 所有登入方式排成一疊、每顆同寬。登入成功後整塊（含標題）不顯示。
- 順序：上次用的排第一並標「上次使用」；沒有紀錄時在 LINE 裡 LINE 第一、iPhone／iPad／Mac Apple 第一、安卓與電腦 LINE 第一。第一顆深綠實心，其餘外框。只顯示會員中心有開通的（`authProviders()`）。
- 第一次用任何一種方式登入＝自動註冊，不另做註冊頁（卡片下方小字說明）。新增登入方式只要中央開通就會自動出現在這一疊，不要再另外加按鈕。

## 登入按鈕順序與顏色（杜杜龍 2026-12-21，取代 12-20「上次用的排第一」）
- 蘋果用戶（iPhone／iPad／Mac）：Apple 第一（推薦）、LINE、Google；其他人：LINE 第一（推薦）、Apple、Google。Google 一律最後。順序固定，不因上次使用而移動。
- 「推薦」那顆與「上次使用」那顆都是深綠實心按鈕（標字「（推薦）」「（上次使用）」），其他外框。程式在 `features/login/login-panel.tsx`。

## 登入按鈕：瓢蟲只在按下的那顆、LINE 用官方標誌（杜杜龍 2026-12-21）
- 讀取中的瓢蟲動畫只顯示在實際按下的那一顆（`login-panel.tsx` 的 `pressed`），不可再固定顯示在第一顆。
- LINE 按鈕圖示用 `LineLogo`（`packages/ui/src/ui/line-logo.tsx`），路徑照 LINE 官方 LINE_logo.svg 原樣，不可自己重畫；`Button` 的 `iconNode` 可放這類自訂圖示。

## 串接指令 2026-12-21.1 核對（2026-12-21）
- 第 91 項：中央 `GET /v1/auth/providers?app_id=learn` 已回 google、line、apple；登入畫面本來就照這個清單顯示按鈕，不用改程式。`INTEGRATED_VERSION` 升 2026-12-21.1。
- 還沒驗證：沒有用真的 LINE、Apple 帳號完整登入、連結、解除連結過（要杜杜龍用自己的帳號在手機實測）。

## 會員裝置登記（杜杜龍 2026-12-22：「每一位註冊的會員要登記手機的裝置詳細資訊，用來排除程式 bug」）
- 會員登入後 App 在背景自動送一次（`lib/device-report.tsx`，使用中最多一小時更新一次；不詢問、沒有畫面）：手機型號、作業系統、瀏覽器、螢幕解析度、可用範圍、是不是主畫面 App、語言、網路種類、程式版本。測試身分、檢視別人身分不記。
- 存在 `member_devices`（migration 0324，每位最多 8 種裝置，記第一次與最近一次時間；瀏覽器更新版本不算新裝置）。刪除帳號時一起刪（`purgeMember`）。判讀唯一一份在 `contract/device.ts`。
- **iPhone 不提供型號**，只能用螢幕大小列出可能的幾款；加到主畫面後也看不出當初是用哪個瀏覽器加的（系統一律用 Safari 核心）。安卓 Chrome、三星瀏覽器有真正型號。
- 看的地方：會員資訊面板（`MemberSheet`）的「使用裝置」，**只有超級管理員看得到**（`GET /admin/member-devices`）。只用來排除程式問題，不可拿去做別的用途。
- **最近使用時間要準（杜杜龍 2026-12-23）**：以前一天只送一次、而且整個 App 重新開啟才送，時間常停在很久以前。改成開啟、從背景切回來、一直開著用，只要離上次登記超過一小時就更新一次（`lib/device-report.tsx`）。

## 填到一半的內容會保留（杜杜龍 2026-12-23 iPhone 錄影：姓名打一半被清掉、又要重選身份）
- `features/profile/profile-draft.ts`：選過的身份、還沒儲存的欄位先記在這支手機；畫面重新載入、切去 LINE 查名字、關掉再開都接著填。只記「和已儲存的不一樣」的欄位；一人一份，換人登入看不到。儲存成功或按「放棄」就刪，最久 7 天。檢視別人身份時不記。
- 還沒選過身份的會員，表單一律可以直接選、直接填，不會被「資料完整先鎖住」擋下。

## 會員中心沒有回答＝「暫時不知道」，不可以當成沒有權限或已登出（杜杜龍 2026-12-23，串接指令 2026-12-23.1 三、32，檢查清單第 92 項；全生態系規則）
> 起因：杜杜龍是超級管理員，課程頁卻跳出「需要課程管理權限」。會員中心一瞬間回 500，行動大學把「查不到」當成「沒有任何職務」。會員中心已修好自己的問題；以下是每一款 App 都要遵守的做法（取代同一天稍早的「150 毫秒重問一次、沿用 7 天內的職務」）。

- **什麼才是答案**：401（登入無效）、403（沒有權限）、404／409／422 與 200 的內容。**5xx、429、逾時、斷線一律是「不知道」**：不可顯示「沒有權限」「獎銜不符」、不可登出、不可降成一般會員或訪客、**不可存進任何快取或資料庫**（`isUnknown()`）。
- **登入失效只有一種**：`/v1/auth/refresh` 回 401 `invalid_refresh`。其他任何結果都保留登入。
- **會員中心回 401（短期憑證要換）**：伺服器一律回 401，不可以悄悄當成訪客；App 換一張新的再送一次。登入真的失效時，公開內容照樣用訪客身分看得到。
- **怎麼重問**（`packages/server-shared/src/central-ask.ts` 的 `createCentralFetch`，伺服器與 App 同一份）：只是查詢的（GET、lookup、資格、換憑證）最多問 3 次，照 `Retry-After` 的秒數等；要等超過 3 秒的（429 通常 60 秒）不站著等，改成「時間到以前這位會員的這個網址不再送出」。**會寫入的永遠只送一次**。
- **還是問不到時**（`memberContext` 回 `unsure`；用途由 `core/request-need.ts` 的 `requestNeed()` 判斷）：
  - 看畫面、自己的小事：沿用這台伺服器 5 分鐘內問到的職務（只放記憶體）。
  - 限定內容、管理資料、任何寫入與管理動作：一定要現在問得到，問不到回 503 `identity_busy`＋`Retry-After: 2`＋「網站正在升級中，請3分鐘後再試」。App 會照秒數自動再送一次。
  - 內容可能不完整時回應帶 `x-identity-unsure`，App 隔 2 秒自己再問一次。
  - 新增網址：GET 預設是看畫面、其他預設最嚴格。管理用的 GET 不在 `/admin` 底下時加進 `MANAGE`；看限定內容的加進 `CONTENT`；只動到自己資料的寫入加進 `OWN`。
- **`s.unsure` 時不可以把職務、中心、獎銜寫進資料庫**，否則會把管理員記成一般會員。
- **App 端**（`api/central.ts`、`api/client.ts`、`state/session.tsx`）：換不到憑證時保留上次的會員畫面，不用訪客身分去問（`loginPending()`），背景 4／10／30／60／120 秒再問，問到自動補上；短影音首頁讀不到第一批也會自己再讀。
- **不可以把還沒完成的等待（Promise）放在程式最外層給別的請求共用**：發起的人一關掉頁面，後面的請求會全部卡住。最外層只放讀好的資料與時間；要避免同時重複問用 `packages/server-shared/src/request-scope.ts` 的 `createTurns`。測試會掃描三款 App 的程式擋下。
- **回報版本、背景工作**一律 `background()`／`inBackground()`（＝這個請求自己的 `ctx.waitUntil`），不可以丟著不等。
- **減少重複詢問**：每位會員每分鐘最多 120 次。`/me?fresh=1` 10 秒內問過就不再問；同一個請求裡同一項資料只問一次；自己改完資料仍要 `forgetMember(sub)`（不帶秒數）才會立刻看到新的。
- 依杜杜龍 2026-12-07 的永久規定，「請稍後再試」一律用共用的升級中文字，不用串接指令建議的「暫時連不上」。
- 測試：`apps/launch/tests/central-unknown.test.ts`、`central-flaky.test.ts`，`apps/homework-api/tests/central-unknown.test.ts`，`apps/hglobal-join/tests/central-unknown.test.ts`。改到登入或權限時，把會員中心換成 500 與 429 各跑一次：超級管理員的按鈕不可以消失、不可以出現「沒有權限」。

## 帳號合併搬資料：不可以碰 `_cf_` 開頭的表（2026-12-23 修正）
- `catchUpMerges` 每小時把會員中心合併過的帳號資料搬過來。2026-12-22 08:00（UTC）起每次都失敗（`not authorized: SQLITE_AUTH`）：Cloudflare 在資料庫裡多了一張自己用的隱藏表 `_cf_KV`，讀它的欄位會被擋，整個工作就停住。`memberCols` 已排除 `_cf_*`；以後列出全部資料表的程式都要排除 `sqlite_*` 與 `_cf_*`。
- 停住超過 6 小時會主動提醒（`member-merge`）。

## 串接指令 2026-12-24.1：接上用量保全（三、33，檢查清單 93）
- 做法與規則見 docs/rules/performance-ops.md「用量保全」。測試方式：請會員中心的 AI 實際暫停一次 → 行動大學的背景工作停下、會員照常用 → 按「恢復」→ 10 分鐘內接著做。

## 串接指令 2026-12-25.1：會員自己綁定夫妻先關閉（三、21／三、32，檢查清單 94）
- 逐項核對結果：(1) 行動大學沒有「綁定配偶」的按鈕或畫面＝不適用；以後也不要加，需要時寫一行「夫妻請聯絡管理員登記」。(2) 夫妻名單管理（超級管理員）、讀取夫妻資料、解除綁定都沒變，程式不用改。(3) 登入類的次數上限改成照每一個登入算，429 不當成登出（`api/central.ts` 只認 401 `invalid_refresh`），不用改。(4) 從行動大學打開會員中心後台，操作金鑰時會要求 passkey，不用改。
- 繳作業系統、點餐系統也沒有「綁定配偶」的畫面，429 早就當成「暫時不知道」，這一項同樣不用改（兩款的 `INTEGRATED_VERSION` 因為別的項目還沒補完，維持原本的值）。

## 每一款 App 認人、連結、合併帳號的九條（杜杜龍 2026-12-27，會員中心串接說明 2026-12-27.3）
- 正本是 `apps/id/src/handoff.ts` 的 `ACCOUNTS`，每一種接法的公開說明（`https://id.hglobal1985.com/handoff/<代號>`）都有同一份。要改先問杜杜龍，改了版本要跟著加。
- 九條：①認人只看固定會員編號（sub），同一個人在同一個 App 永遠不變、不給別人重複使用 ②不可以用姓名、Email、電話自動合併 ③要有「登入方式」頁面，連結 Google、LINE、Apple、寰宇帳號 ④要連結的編號已經屬於另一個帳號時，不要只顯示錯誤，問他「這是你的另一個帳號，要合併成一個嗎？」 ⑤列出留下哪個、併掉哪個、會搬什麼，說明合併後不能分開；本人按同意才合併，按「先不要」完全不動 ⑥詢問 10 分鐘內有效、只能用一次、只限目前登入的這個人 ⑦資料、點數明細、登入方式一起搬；一次性的贈送只算一次，領過的獎勵不能再領 ⑧兩個都是正式帳號，或各自連了同一種登入的不同編號時，不自動合併，請會員聯絡管理員 ⑨合併在各 App 自己的資料庫完成，不把點數或使用紀錄傳給會員中心。
- 參考實作：繁星回聲 https://echo.starry.phd 。取代舊的「已經連到別人的，要拒絕，不可以改連過去」。
- **會員中心自己合併帳號時，編號會變**：留下來的那個不變，被併掉的那個人下次登入拿到留下來的編號（`apps/id/src/members/merge.ts`）；七天內可以拆回。查得到會員資料的 App 靠名冊事件 `merged`／`split`（舊接法 `member.merged`）知道；**「只用寰宇帳號登入」的網站現在收不到通知**，說明裡寫的是開新帳號的畫面要有一行小字，請用過的人用原本的方式登入再連結（不要變成每個人都要回答的問題）。要不要改成登入時一起告訴對方舊編號，等杜杜龍決定（`docs/pending-decisions.md` 第 37 項：對外只給編號、名字、大頭照三樣，多給要先問他）。

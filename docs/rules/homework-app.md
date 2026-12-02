# 杜杜龍規則：寰宇繳作業系統（homework）

- **寰宇繳作業系統（杜杜龍 2026-11-26）**：獨立 App（iOS、Android、網頁），專門繳作業；第一份作業是「美力之星 第二屆」。完整需求在 `docs/homework/spec.md`。原本放在 GitHub `hglobal1985/check`，杜杜龍 2026-11-26 決定併進 `learn` 專案（保留修改紀錄），舊專案封存。對外仍是兩個獨立的 App：網址 https://homework.hglobal1985.com、Cloudflare Worker `check`（D1 `check`、R2 `check`）、中央會員登記 `check`、商店上各自一個 App（套件名稱 `com.hglobal1985.homework`）。
- **程式位置**：後端 `apps/homework-api`（測試 `npm test -w @homework/api`；本機 `apps/homework-api/wrangler.local.jsonc`，不提交，`DEV_LOGIN=on` 才能用「dev:代號」登入，admin 開頭＝超級管理員）；App `apps/homework-app`（型別檢查 `npx tsc --noEmit -p apps/homework-app/tsconfig.json`；前後端共用格式用 `@homework/contract`＝`apps/homework-api/src/contract.ts`）。建立美力之星各堂與項目：`node apps/homework-api/scripts/seed-meili.mjs <網址> <Token> [作業編號]`。
- **畫面一律用共用元件**（見 `docs/rules/shared-ui.md`）：`apps/homework-app/src/kit.tsx` 只是把繳作業系統原本的元件名稱接到共用元件上，不可在裡面另畫樣式；新畫面直接 import 共用元件。
- **中央會員**：串接指令永遠以 https://id.hglobal1985.com/handoff/homework 最新版為準，只補差異；版本寫在 `apps/homework-api/src/central.ts` 與 `apps/homework-app/src/central/config.ts` 的 `INTEGRATED_VERSION`。登入只走中央登入中繼（網頁 Refresh Token 放 sessionStorage，照串接指令）；會員主鍵只用 member_id；不保存 Amway 資料；顯示名稱是必要副本（表 `people`），中央 webhook `member.deleted` 會連同作業檔案全部刪除（`deleteMemberData`）。webhook 網址 `https://homework.hglobal1985.com/api/central/webhook`，金鑰 `CENTRAL_WEBHOOK_SECRET` 由杜杜龍在 Cloudflare 後台設定。
- **權限**：活動管理員＝中央超級管理員或活動 manager；老師＝管理員或活動 teacher；只有老師能評分；組長只能確認／退回（要寫原因）、留言、編自己這組；同組組員互看已送出的作業，預設看不到分數。作業檔案沒有公開網址，一律用 10 分鐘有效的下載憑證（`/f/<憑證>`）。
- **部署（2026-11-27 已上線 https://homework.hglobal1985.com）**：在最新的 `main` 執行 `CLOUDFLARE_API_TOKEN=dummy npm run deploy -w @homework/api`（先打包網頁版 → `scripts/embed-static.mjs` 把網頁檔包進 Worker〔雲端環境上傳靜態資源會被代理擋下，與行動大學同一做法〕→ 套用 migration → 部署）。送審 App Store／Google Play 前要先問杜杜龍。「美力之星 第二屆」已建立（草稿，6 堂 17 項）。從中央登入回來的 `/auth/done` 由 `app/auth/done.tsx` 依 `useSession().returnTo` 導回原頁（不可在根版面把 /auth 路徑一直顯示讀取中）。
- **第二批共用（2026-11-27）**：繳作業系統的底部主選單改用共用 `BottomBar`（分頁在 `apps/homework-app/src/lib/nav-tabs.tsx`：作業、批改〔只給老師、管理員、組長〕、通知、我的＋至尊／超派模式鍵）；作業照片點開用共用看圖程式 `EdmLightbox`；照片壓縮用共用 `cropCompress`、網頁版短影片在瀏覽器裡用共用的影片壓縮模組壓縮，畫質依「上傳設定」（與行動大學共用的 KV）；進度條用共用 `UploadProgress`。`api()` 的參數順序已改成與行動大學相同：`api("POST", "/路徑", 內容)`。`/api/me` 多回 `staff`、`toReview`（底部選單用）。
- **手機推播與影片（2026-11-27）**：繳作業系統的站內通知（`notify()`）新增後在背景推到手機（`flushPushes`，排程每小時補推），訂閱存在 `push_subs`（migration 0002）；「我的」頁有「加入主畫面」卡片與「手機推播」開關（`features/push-card.tsx`，共用的 `lib/web-push.ts`）。推播金鑰在 Cloudflare Worker `check` 的 Secret `VAPID_PRIVATE_JWK`（沒設定時開關顯示「推播功能還在設定中」；換金鑰後學員要重新開一次推播）。學員的短影片點了在畫面內播放（共用 `VideoViewer`＋與行動大學同一條播放控制列 `ControlsBar`；App 版用 expo-video 在 App 內播放）。推播金鑰 `VAPID_PRIVATE_JWK` 已設定（2026-11-27）。中央 webhook 金鑰已設定（2026-11-27 收到中央測試通知）。
- **行動大學原本的作業功能已徹底刪除（杜杜龍 2026-11-27）**：程式（`homework.ts`、`app/homework/*`、`features/homework/*`、學習中的「我的作業」卡、課程頁的作業入口、課程設定的「作業與批改」「學員分組」）與資料表（migration 0154 刪除 `hw_*`，刪除前確認正式資料全是空的）都已移除。作業一律在寰宇繳作業系統，行動大學不要再做作業功能。

## 測試推播按鈕（杜杜龍 2026-11-27）
- 「我的」頁的推播卡改用共用元件 `PushCard`（見 shared-ui.md 第四批）：開關開啟後有「傳一則測試通知給我」（`POST /push/test`，只推給自己帳號開過推播的裝置，回報送到幾支）與手機端排查步驟。
- iPhone 共用登入用的 Apple 開發團隊代碼已填在 `apps/homework-app/app.json` 的 `extra.appleTeamId`（4W7QRTXN5Y，不是秘密）。

## 先建組別、組長邀組員（杜杜龍 2026-11-27）
- 流程：老師以上在「分組」頁按「＋新增組」（新增後直接取組名）→ 每組按「邀請組長」產生組長邀請連結（`POST /activities/:id/invites {role:"leader", groupId}`，7 天內有效、只能一人使用，`invites.group_id`）→ 組長接受（`/invite/<code>` 頁，`GET /invite/:code` 顯示是哪一組）後直接成為該組組長（不必等核准；原本的組長會被換掉；已經是老師／管理員的人不能接受）→ 組長在分組頁按「分享連結」邀組員。
- 組員用本組連結申請加入（作業設定「加入要核准」時）：組長和管理員都會收到通知；**組長可以自己核准或拒絕本組的申請**（`personAction` approve／reject 允許本組組長；移出作業仍只有管理員）。

## 作業檔案備份（杜杜龍 2026-11-27）
- **刪除日期**：管理頁有填「自動刪除日期」就用它；沒填就是「活動結束日後 2 個月」（`retentionOf`）。兩個都沒有就不自動刪。只刪檔案，成績與評語保留。
- **提醒**：活動結束隔天通知一次「已結束，請下載作業備份」，刪除前 30／7／1 天再提醒；**站內通知＋手機推播＋Email**，通知管理員、老師與全體組員。老師以上的連結開「全部檔案」（`/files/:id?all=1`），學員開自己的（`/files/:id`）。
- **Email**：只寄 `notices.email = 1` 的通知（目前只有備份提醒），寄信當下才用中央「聯絡查詢」拿信箱（伺服器共用模組 `packages/server-shared/src/central-service.ts`，用途 `course_notice`，用完即丟）。需要：Worker `check` 的 Secret `CENTRAL_SERVICE_SECRET`（杜杜龍在中央後台替 check 建立服務金鑰並核准 course_notice 用途）＋ `send_email` 綁定（寄件人借用 `noreply@learn.hglobal1985.com`，顯示名稱「寰宇繳作業系統」）。缺一個就不寄 Email，站內通知與推播照常。
- **一鍵下載備份**：備份頁最上面的按鈕（`GET /activities/:id/backup` 產生 1 小時有效的下載連結 `/z/<憑證>`）。伺服器邊讀邊打包成 ZIP（共用模組 `packages/server-shared/src/zip-stream.ts`，不壓縮、UTF-8 中文檔名、重複檔名加 (2)），每包最多 400MB，太大自動分成好幾包。資料夾：`作業名稱/課程/作業項目/（全部時加學員名_）檔名`；文字作業存成 .txt，連結收在「連結.txt」。學員只能下載自己的，老師以上可以下載全部。

## 錯誤回報（杜杜龍 2026-11-27）
- 用共用元件 `lib/error-report.ts`（與行動大學同一份；送到 `@/lib/app-assets` 的 `APP_ORIGIN`＋`ERROR_REPORT_PATH`）。繳作業系統的伺服器 `POST /api/client-errors`（不用登入、同一來源每分鐘最多 10 則）只寫進 Cloudflare 的錯誤紀錄，不存資料庫、不含會員身分。舊版網頁檔案失效時自動重新載入。

## 後端拆檔（杜杜龍 2026-11-27，做法同行動大學）
- `apps/homework-api/src/core.ts`：型別、權限、資料轉換、通知推播 Email、保存期限、路由表 `routes` 與登記函式 `on`。
- `routes/*.ts`：account（我的、首頁、推播、上傳設定）、activities（作業、堂與項目、加入）、people（分組）、submissions（繳交、批改、留言）、files（通知、檔案保存、一鍵下載備份）、system（錯誤回報）。每個檔被載入時用 `on()` 登記網址。
- `api.ts`：依序載入 routes 檔（**載入順序＝網址比對順序，不要隨意調換**）、`handleApi`、檔案下載、webhook、排程；`export *` 轉出全部，舊的 import 不用改。
- 「新增通知後背景推播」用 `setPushSoon()` 設定（拆檔後不能跨檔案直接改值）。拆檔時比對過 54 個網址的登記順序與拆檔前完全相同。

- **每週備份（杜杜龍 2026-11-27）**：繳作業系統的永久資料（活動、章節、項目、成員、繳交、檔案中繼資料與文字、留言、檢舉）由 `apps/homework-api/src/weekly-backup.ts` 每週備份到 R2 `check` 的 `backups/`；規則見 `docs/rules/member-central.md`「每週備份」。新資料表要備份就加進 `HOMEWORK_BACKUP_TABLES`（預設不備份）；不要把 `invites`、`tickets`、`push_subs`、`people` 加進去。

## 農場遊戲風（杜杜龍 2026-11-30，決定用「一般網頁＋動畫」，不用遊戲引擎）
- **主題**：繳作業系統改成農場遊戲風，列為「全站統一設計規範的例外」，**只有繳作業系統**用；行動大學與其他 App 不變。完整設計（29 張學生端畫面對照表、哪些做完了、還沒做的）在 `docs/homework/farm-design.md`，接手前必讀。
- **換膚方式**：`apps/homework-app/src/theme/tokens.ts` 與 `theme.ts` 蓋掉共用的顏色（農場只有一種配色，不跟手機深色模式走）；共用元件（按鈕、卡片、上拉面板、底部選單）因此自動換色。**不要**去改 `packages/ui` 的顏色。
- **農場元件**在 `apps/homework-app/src/farm/`：`palette.ts`（常用色）、`anim.tsx`（Sway 搖、Bob 浮、Drift 飄、Pop 彈出、拋物線飛行工具、`useReduceMotion`）、`ui.tsx`（FarmPanel 木框面板、Coin／CoinBadge 金幣＝分數、Crop 作物、FarmField 農田、FarmBanner 風景）、`harvest.tsx`（出貨動畫）。圖示一律用 `@expo/vector-icons` 的 MaterialCommunityIcons（先到 glyphMap 確認名稱存在；`coin` 沒有，金幣用 `Coin` 元件）。
- **動畫規則**：用 React Native 的 `Animated`（`useNativeDriver: true`），不加動畫函式庫；動畫只是加分，不能擋住操作（點一下可跳過）；使用者開了系統「減少動態效果」就不播飛行，只顯示結果（`useReduceMotion`）。遊戲動作一律保留一般按鈕當備用方式。
- **對照**：分數＝金幣；每堂＝一塊田；作業項目＝作物（未繳＝種子、草稿＝發芽、已送出＝開花、已評分＝結果、退回＝枯黃發芽）；送出作業＝出貨（作物飛進出貨箱）；評分結果＝「出貨結算」。
- **已取消至尊模式**：`lib/nav-tabs.tsx` 的 `SHOW_MODE_KEY = false`（共用 `bottom-bar.tsx` 讀這個旗標，沒宣告的 App 照舊顯示模式鍵）；`useModeProfile()` 永遠回完整版；「我的」頁已拿掉開關；以前開過至尊模式的人啟動時自動切回。
- **視覺驗證做法**：`cd apps/homework-app && npx expo export --platform web --output-dir <暫存資料夾>`，用 Node 假伺服器（提供 `/api/me`、`/api/home`、`/api/activities/:id`、`/api/items/:id`…的假資料）＋ Playwright（`sessionStorage.homework.dev=dev1` 走本機測試登入）截圖。
- **像素美術（杜杜龍 2026-11-30，學星露谷物語的像素調性、素材全部原創）**：素材在 `src/farm/art.ts`（文字格子畫法，見 `docs/homework/farm-design.md`「美術風格」）；顯示用 `Sprite`（`sprite.tsx`，px＝放大倍數，整數）、鋪磚用 `Tiled`；方框／按鈕用 `PixelBox`／`PixelButton`（`pixel-box.tsx`，階梯缺角＋硬陰影）；字用 `GameText`。`kit.tsx` 的 `Card`／`Btn`／`Chip`／`Seg`／`Progress`／`Field` 已全換成像素版，所以全站畫面自動變像素風；**不要**再用圓角膠囊或另畫樣式。新增素材先跑 `scripts/preview-art.mjs` 看過。**不可使用或描摹原作的圖片**。
- **新增的農場畫面元件**：`scenes.tsx`（`TitleScene` 登入標題畫面）、`tour.tsx`（新手導覽，用 localStorage／SecureStore 記 `check.tour.v1`）、`FarmCelebration`（豐收慶典）、`features/uploads/upload-progress.tsx`（加工機進度；覆蓋共用版）。留言快速短句在 `features/files.tsx` 的 `QUICK`。
- **農場後端功能（杜杜龍 2026-11-30）**：分組方式（老師指定／屋長邀請／學員自選＋每間床位數）、自選小屋、送禮提醒（取代催繳）、農場日誌、小屋排行與集資包（個人名次預設隱藏）、鎮上展覽館、任務板、金幣與外觀商店、豐收證書。**金幣和成績分數完全分開，商店不扣成績**；**沒有「依中心分組」**（中心是 Amway 資料，本 App 不保存）。細節與資料表見 `docs/homework/farm-design.md`「後端設計」。畫面：`app/farm/[id].tsx`（農場中心六個分頁）、`app/houses/[id].tsx`、`app/journal/[id].tsx`。裝備的小動物與裝飾由 `FarmBanner` 讀 `GET /farm/wallet` 顯示。新增商品或任務只改 `contract.ts` 的 `COSMETICS`／`TASKS`（商品要同時在 `art.ts` 畫素材、`app/farm/[id].tsx` 的 `SHOP_ART` 對應、`FarmBanner` 顯示）。
- **多風格系統（杜杜龍 2026-12-01，違反視為嚴重錯誤）**：換新畫面風格時**一律保留舊風格**，之後還會陸續新增風格。目前 `garden` 花園手帳（預設）、`pixel` 像素農場。**風格由每份作業（系列）的最高管理員在「作業設定 > 畫面風格」指定，學員不能切換**（後端 `PATCH /activities/:id { theme }` 要 `needManager`；不可再做學員自己換風格的入口）。**所有農場元件都要依 `useFarmTheme()` 換外觀，不可寫死某一種風格的長相**；顏色一律走 `useTheme()`（`theme/tokens.ts` 的 `PALETTES`）。新增風格的步驟與架構見 `docs/homework/farm-design.md`「多風格系統」（前端 `themes.ts` 與後端 `contract.ts` 的 `THEME_IDS` 都要加）。素材新風格沒畫的，會自動用像素素材頂替。`react-native-svg` 是向量素材用的套件（SvgXml，不可用濾鏡）。
- **離開保護與新風格（杜杜龍 2026-12-01）**：①填寫面板一律用 `Sheet` 並傳 `dirty`（有寫了沒送出的內容時，上一頁／手勢／往下滑會先問「放棄／繼續編輯」）；整頁有沒存的修改（作業項目頁的說明與申報數量、批改台與看繳交頁的評分）用 `useUnsavedPrompt`。新增任何表單都要照做，並用瀏覽器上一頁實測。②**紙卡系風格**（花園手帳 `garden`、水彩藍天 `ocean`）共用同一套畫法，顏色一律走 `useSkin()`（`farm/themes.ts` 的 `SKINS`）與 `useTheme()`，**不要在元件裡寫死顏色，也不要用 `=== "garden"` 判斷**（用 `useSkin().paper`）。③首頁每張作業卡用 `ThemeScope` 各自顯示該作業的風格。④老師端成績總表：`GET /activities/:id/scoreboard`、`app/scores/[id].tsx`。⑤「依中心分組」仍不做（中心是 Amway 資料，要先請中央提供即時查詢）。
- **蠟筆塗鴉風格 `crayon`（杜杜龍 2026-12-02 選定）**：第 4 款畫面風格，原有 3 款都保留；管理員在「作業設定 > 畫面風格」切換。手繪感用 `useSkin().hand` 判斷（不要用 `=== "crayon"`）；素材在 `farm/crayon.ts`（SVG 不能用濾鏡）。細節見 `docs/homework/farm-design.md`「蠟筆塗鴉」。
- **蠟筆風格的動畫與固定卡片（杜杜龍 2026-12-02）**：蠟筆風格的課程卡一律同一高度（6 個作業兩排的高度）；動畫與遊戲元素（彩帶、等級、按鈕彈簧、作物動畫…）集中在 `farm/fx.tsx`、`farm/fx-game.tsx`，**只在 `useSkin().hand` 時使用，其他風格不可改動**。新增畫面或元件時，蠟筆風格的新動畫也放這兩個檔。
- **設計預覽圖產生器（2026-12-02）**：杜杜龍選風格與版面時看的預覽圖，產生腳本在 `docs/homework/previews/`（說明見該資料夾的 README.md）；預覽圖一律用 SendUserFile 傳圖，不用 Artifact。下一件待決定的是蠟筆風格首頁改成「凡爾賽花園」（G1–G5 五版預覽，等杜杜龍選版），見 `docs/homework/farm-design.md` 最下面的「交接（2026-12-02）」。

- **美國總部亞達城風格 `ada`（杜杜龍 2026-12-02）**：第 5 款畫面風格（原有 4 款都保留，管理員在「作業設定 > 畫面風格」切換）。學員首頁是空拍廣場（交誼廳、磚地廣場、石牆圓花壇＋不鏽鋼地球，花壇依堂數自動切扇形，3～12 堂以上都行）；**沒有底部選單**（頭像＝我的、右上「老師回覆」＝通知、點花圃或「開始作業」進作業），其餘功能全部收進**交誼廳**（原「農場中心」，**全站統一改名「交誼廳」**）。國旗只放在交誼廳的「國旗」分頁，安麗官網市場清單**一國一面**、順序美國 > 台灣 > 中國，會飄揚。細節與檔案位置見 `docs/homework/ada-city.md`。蠟筆系畫法用 `crayonLike(theme)` 判斷，不要寫死 `=== "crayon"`。
- **全站 UI 都要有遊戲互動與動態（杜杜龍 2026-12-02 永久指示）**：繳作業系統每個頁面的內部 UI 都要有豐富的遊戲交互與動態表現（例如國旗飄揚、按鈕彈簧、進場彈出、閃光、角色走動）；動畫一律 native driver、不擋操作、開「減少動態效果」就靜止。新畫面照做；舊畫面逐步補（亞達城風格先做首頁與交誼廳）。
- **亞達城風格沒有任何底部選單（杜杜龍 2026-12-02）**：改用置頂按鈕列 `farm/ada-dock.tsx`（作業、老師回覆＝通知、批改、我的，樣式同首頁「老師回覆」，永遠在每頁最上方）；新增頁面不需要另外處理。首頁用 `useAdaHomeFlag()` 登記後置頂列會隱藏。
- **亞達城風格版面規則（杜杜龍 2026-12-02）**：首頁與交誼廳都是**一頁式、不能上下滑**（內容超過才放進上拉面板）；所有頁面**不畫上方工具列**（返回在置頂按鈕列左邊）；功能按鈕一律用 `DockButton`（圖示方框＋描邊字，同首頁「老師回覆」）；國旗飄揚**不跟著減少動態效果停止**。
- **亞達城風格的按鈕要統一（杜杜龍 2026-12-02）**：每一頁最上方都是同一排置頂按鈕（返回｜作業、老師回覆、批改、我的），首頁與交誼廳也一樣，不可各頁自己放返回／通知按鈕；交誼廳的功能按鈕開的是 `GamePanel` 遊戲式視窗（不是上拉面板）；上拉面板或視窗裡要前往別頁，一律先關閉再前往（`afterSheetClose`）。
- **亞達城風格的按鈕不占版面（杜杜龍 2026-12-02，取代「置頂按鈕列」）**：全站只有左上「返回」、右上「選單」兩顆浮動按鈕（`AdaDock`），選單展開才看到作業、老師回覆、批改、我的；首頁與交誼廳是滿版場景（`useFullBleed()`），其他頁面內容自動往下留 54px。新增滿版頁面要呼叫 `useFullBleed()`。
- **亞達城風格浮動按鈕只剩一顆（杜杜龍 2026-12-02，取代「返回／選單」）**：右上角，花園首頁與清單是「老師回覆」，其他頁面與視窗是「✕」；不可再加漢堡選單、返回鈕、「我的」「作業」鈕。被別頁蓋住的滿版場景要卸掉自己的動畫（見 `AdaHome`），網頁版的大量動畫一律用 CSS 動畫，不要用 Animated（沒有 native driver 會卡死）。
- **亞達城首頁視覺定案（杜杜龍 2026-12-02，選「B 低角度仰視」）**：①交誼廳＝八角形建築、蹲低仰視（`ada-art.ts` 的 `hallXml`，用簡單 3D 投影畫；外牆三層、深色屋頂、八角玻璃天窗鼓，左右超出螢幕）；②天空只有素雅藍天白雲，不畫遠景的牆、草、樹；交誼廳下方不放灌木；③旗桿插在地球正上方中央（`POLE`），掛台灣國旗；④花壇放大（`PLANTER`），不放任何彩色圓球：一堂＝一個扇形，裡面**一個作業一格田**——未繳＝土色（退回＝土色加一小片枯葉），草稿／已繳／組長通過／老師批改＝綠色並長出對應的花（`PlotState`、`cellsOf`、`flowerSvg`）；⑤地球所有陸地統一銀色（沒有咖啡色／古銅色）；⑥國旗是柔軟布料的飄揚（`ada-flags.tsx`：旗面切 5～10 條，起伏相位從旗桿傳到旗尾，加明暗；網頁用 CSS 背景圖＋關鍵影格，手機 ≥40px 的旗用切條、更小的用整面翻動）。
- **交誼廳國旗景深走廊、第一次不空白、載入加速（杜杜龍 2026-12-02）**：①交誼廳國旗改成 `FlagDepth`（`farm/ada-flags.tsx`）：左右各一排旗桿往中間消失點排開（透視縮放 k＝1／(1＋0.5d)），**上下滑動（手機手指、網頁滾輪、▲▼ 鈕）＝前進後退**，放開後滑行並停在整對旗子，下方顯示目前這對的國名；點遠處的旗子走到它面前、點最近的旗子顯示國名；只畫眼前約 10 對（不畫全部 61 面）；走廊區從四大基石展板底座下方開始，**展板不可被旗擋住**，下方功能按鈕不動。滑動區要加 `data-no-pull-refresh`（`dataSet={{ noPullRefresh: "" }}`），不然往下滑會觸發整頁下拉重新整理。②**網頁版 CSS 動畫不可用 react-native-web 的 `animationKeyframes` 寫在一般 style 裡**：實測會被丟掉（animation-name＝none），旗面根本不動（舊版國旗在網頁一直沒動）；要自己把 `@keyframes` 寫進 `<style>`，再用 `animationName` 指定（見 `ada-flag-wave.tsx` 的 `webKeys`）。③國旗資料與動態元件分開：`ada-flag-wave.tsx`（`WavingFlag`，不含各國資料）、`ada-flag-tw.ts`（首頁只要台灣一面）、`ada-flag-data.ts`（61 國，只有交誼廳載入）；首頁不要 import `ada-flag-data`，否則啟動要多下載整包國旗。④「進交誼廳第一次空白」的處理：首頁畫好 1.2 秒後 `router.prefetch` 先把交誼廳程式檔載好（`AdaHome`）；交誼廳先畫場景與按鈕，下一格才畫國旗（`flagsOn`）。⑤啟動加速：`SessionProvider` 的 `appConfig()`（問中央維護／版本）與還原登入同時進行；網頁 `<head>` 加 `preconnect` 中央（`embed-static.mjs`）。
- **國旗第二版（杜杜龍 2026-12-02，取代上一條對旗面做法與按鈕的描述）**：①左右**對稱**（右排旗桿在右、旗往左飄，`WavingFlag` 的 `anchor`）；②**點國名開啟該國安麗官網**（`Market.url`，來源 amwayglobal.com「Select Your Market Site」，2026-12-02 抓取，61 國都有；市場有增減時連網址一起改 `ada-flag-data.ts`）；③不顯示編號／總數、**沒有上下箭頭鈕**；④滑動慣性拉長（摩擦力小、速度放大）；⑤最遠端的旗子貼在四大基石展板底座（消失點 `yh`＝2）；⑥旗走過身邊時變巨大、極度模糊（`blurOf`）、半透明並蓋過下方功能按鈕（國旗層畫在按鈕之後，走過的旗 `pointerEvents="none"` 不擋點擊）；⑦滑動時整個牆面與四大基石展板微微放大縮小（`zoom`，最多 6%，`HallInterior`）；⑧**旗面橫條紋馬賽克的原因與修法**：舊版用 5～10 條粗直條（網頁用 CSS 背景圖切條），條與條上下錯開成階梯、旗上的橫線被切斷；**網頁版改用 `<canvas>` 逐幀畫約 1.5px 寬的細條（位置連續）**，明暗用整面一條漸層（`source-atop`）疊上，不逐條疊（逐條疊會出現細直紋）；手機 App 仍是粗直條。**以後不要再用 CSS 背景圖切條做旗面。**
- **滿版登記用「編號」不用單一開關（杜杜龍 2026-12-02 回報交誼廳左上角金幣掉下來）**：`useFullBleed`（`ada-dock.tsx`）換頁時新頁面先登記、舊頁面後離開；以前是單一開關，首頁離開時把交誼廳的「滿版」也關掉，交誼廳以為要為浮動按鈕多留 54px。現在每個頁面各登記一個編號，離開只移除自己的。

## 亞達城頂端工具列元件與交誼廳調整（杜杜龍 2026-12-02）
- **頂端工具列＝共用元件 `AdaTopBar`（`apps/homework-app/src/farm/ada-topbar.tsx`）**：花園首頁與交誼廳共用，永遠置頂、位置長相相同。左：頭像＋獎銜（橘色小標）＋暱稱＋等級條（點了去「我的」）；中間置中：作業大標題、「花園 Lv・稱號」；**不顯示金幣、不顯示星星 9/18**。右上角按鈕仍由 `AdaDock` 負責（花園首頁＝老師回覆，其他頁面＝關閉 ✕）。新的亞達城頁面要用頂端工具列就用這個元件，不要另寫。
- **獎銜來源**：`GET /me` 多回 `rank`（本人獎銜中文名稱）。後端用本人 Token 即時讀中央 `/v1/me/amway` 與 `/v1/amway/field-definitions`（`central.ts` 的 `ownRankLabel`），只放記憶體 10 分鐘、**不存資料庫**（Amway 資料不得保存）；讀不到、選「無」、沒有 amway 權限一律 null＝只顯示暱稱。暱稱＝中央的 display_name。
- **花圃**：花圃下方的 8 個圓形灌木已刪除；整個廣場（交誼廳、地球、旗桿、石牌、道路、花圃）整體上移，讓花圃與粉紅「開始作業」鈕留出距離。
- **國旗走廊 v3**：一排＝一個國家（61 排），左右兩邊是同一面旗；**只有正在檢視的那一排會飄動**（`WavingFlag animated`，其他排只畫靜止的一格，手機版也不跑動畫）；走過身邊的模糊旗子降低（模糊最多 8px、最高透明度 0.5）；最遠的旗子頂端貼到四大基石展板下緣；手指按住拖動比放手後慣性慢（拖動 `DRAG＝STEP×1.7`，慣性速度換算仍用 `STEP`）；四大基石展板放大縮小加強（`zoom` 現在直接是縮放倍率：前進最多放大約 22%，每過一排再呼吸一下）；國名下方只顯示一個國家名，點它開啟該國安麗官網。

## 交誼廳調整二（杜杜龍 2026-12-02）
- 作業大標題＋「花園 Lv・稱號」這一組**只在中央大花園（首頁）顯示**；交誼廳的 `AdaTopBar` 用 `showTitle={false}`。
- 四大基石展板的放大改成**單純隨位置平順放大**（最多 26%），不可再加每排來回「呼吸」的成分：快速滑行時會變成高頻抖動（杜杜龍回報展板異常抖動的原因）。
- 走過身邊的旗子模糊度：最多 3px（原 8px）、最高不透明度 0.8，讓與按鈕重疊的旗子更清楚。
- 國名標籤移到最近一對旗子中間、同一列，備註改「開啟各國官網」；空出的高度（`DOWN`＝56）讓整組四大基石展板往下移（`HallInterior down`）。
- 走過身邊的模糊旗子：旗桿底部一路往下滑，**消失點明顯超出螢幕下緣（滑到整面旗都在螢幕底下才消失）**（`FlagDepth bottomGap`＝旗子區下緣到螢幕底的距離；杜杜龍 2026-12-02）。

## 亞達城修正（杜杜龍 2026-12-02）
- 交誼廳的頂端工具列不等作業資料載入：頭像、獎銜、暱稱立刻顯示，等級先用上次知道的總分（`AdaTopBar` 的 `lastTotal`）。
- **✕ 的去向**：交誼廳（`/farm/<id>`）的 ✕ 固定 `replace` 回這份作業的大花園（`/activity/<id>`）；其他頁面回上一頁。底部分頁（`(tabs)`）設 `backBehavior="none"`：以前從「我的」按返回會跳到分頁的第一頁（繳作業首頁），現在會回到上一個畫面。
- **外觀商店的東西會出現在大花園**：小動物取代小雞（有裝備的優先，以前買了沒裝備的也顯示）、彩虹、花叢裝飾；之後購買會自動裝備（小動物同時只有一隻）。
- **小花圃**：一堂只要有任何成果（草稿、已繳、批改、被退回），整塊一律是綠色，不再綠土混合；全部沒開始才是土色。

## 四大基石展板投射燈（杜杜龍 2026-12-02）
- 投射燈**一開始不開**；點展板＝換下一個狀態（**12 種循環：關燈＋11 色**）；手指在展板上拖曳＝改兩盞燈的角度（左右拖＝左右偏，上下拖＝光束拉長／縮短）。每片展板各自獨立。實作在 `ada-interior.tsx` 的 `Spotlights`／`PanelTouch`。亮著的燈會**呼吸**（明暗起伏）但**不會自己關**；顏色與角度**記住最後設定**（網頁 localStorage、手機 SecureStore，鍵 `check.hall.lights`）。四片展板底座都對齊同一條底線（y＋h＝192）。

## 交誼廳與花園調整三（杜杜龍 2026-12-02）
- **國名標籤＝款式①刻字木紋**：沒有方框，國名超大、像刻在木地板上；下一行「安麗官網」＋開啟連結小圖示，點它開該國安麗官網。
- **圖層**：國旗在最底層，功能按鈕永遠在旗子的最上層（模糊旗子從按鈕下面滑過）。
- **✕ 要立即回到大花園**：`useData` 加了記憶體快取（讀過的資料先顯示、背景重讀），回到有資料的頁面不再轉圈；登出清空快取。
- **鎖死瀏覽器上一頁／下一頁**（網頁版，`lib/browser-nav-lock.ts`）：瀏覽器按鈕與手機返回手勢不會換頁；App 自己的 `router.back()` 放行；上拉面板／全螢幕視窗自己處理的上一頁（`sheetPopRecent`）照舊運作。
- **小動物同時出現**（`ada-pets.tsx`）：預設小雞＋商店買的所有小動物一起在大花園自由走動（不是取代或擇一），點牠會跳起來並冒對話泡泡。

## 國旗資料、第一面旗、投射燈隨機色（杜杜龍 2026-12-02）
- **國旗資料（星星數、太陽尖數、長寬比都要正確，不可粗略畫）**：`apps/homework-app/src/farm/ada-flag-svgs.ts` 是產生檔（不要手改），來源 npm 套件 `svg-country-flags`（Wikimedia 官方旗樣、MIT），只做去空白壓縮（**不要用 svgo 降精度，會掉星星、變形**）；`FLAG_RATIO` 是各旗真實寬／高，旗子高度一律 `寬 / market.ratio`，不再固定 3:2。`ada-flag-tw.ts` 內嵌台灣旗（同源）。要換／加旗：暫裝套件、用上述方式重新產生兩個檔，並把 61 面旗各用 `<img data:image/svg+xml>` 排成一張總表目視核對（不要把多個 SVG 內嵌在同一個 HTML，id 會互相衝突造成假的壞圖）。
- **交誼廳擺第一個的國旗＝安麗會員編號開頭的 ISO 兩碼**（例 TW9475831→TW，查不到用台灣）：後端 `ownCountry()`（`central.ts`，即時向中央 `/v1/me/profile` 讀、只放記憶體 10 分鐘、不存資料庫）→ `/me` 的 `country`；前端 `FlagDepth country`，資料晚到會自動滑到該旗，手指動過後就不再自動跳。
- **投射燈**：12 種狀態（含關燈），每次點擊隨機換成「不同於目前」的一種（`randomOther`）；顏色用高飽和、色相差大的 11 色；光束不透明度 0.95→0.12。記憶、呼吸、拖曳角度不變。

- **交誼廳改版：進 App 第一頁＝交誼廳、B 款按鈕、切換作業、後花園、我的頁面（杜杜龍 2026-12-02）**：
  - **「我的作業」清單頁已刪除**。`app/(tabs)/index.tsx` 現在是進 App 的轉送頁：有作業就直接進「上次進入的作業」（`rememberActivity`／`getLastActivity`，存在這支裝置）的交誼廳（亞達城風格；其他風格進 `/activity/<id>`），每次回到這一頁都會再送一次；沒有作業（或等核准）才停在這裡說明怎麼加入。八角形空拍首頁 `ada-home.tsx` 已刪除，`/activity/<id>` 遇到亞達城學員直接轉到 `/farm/<id>`。右上角在交誼廳是「老師回覆」（`AdaDock`），其他頁面是 ✕。
  - **交誼廳 B 款按鈕**（`app/farm/[id].tsx` 的 `AdaHall`）：七顆功能鈕（任務、商店、圖鑑、後花園、排行、證書、小屋）排成彩虹弧，中央大金圓鈕＝**切換作業**（`SwitchHub`），下面小牌子寫目前作業名稱。四大基石展板與兩側萬國旗不動。「切換作業」視窗（`SwitchActivity`）列出我所有作業，點一門就換成那門的交誼廳（`router.replace`＋`setFarmTheme`）；老師／管理員的列另有「批改」「名單與成績」「設定」，超級管理員有「新增作業」（`features/new-activity.tsx`）。
  - **小屋保留**（分組、屋長、集資包都在）。小屋視窗集中所有分享：`ShareSection`＝組長「分享本組加入連結」、管理員「分享作業加入連結」「邀請組長／換組長」「產生老師邀請連結」（API 與 `groups/[id]`、`manage/[id]` 相同，原頁面保留）。
  - **國旗修正**：右側遠方國旗的旗面原本離開旗桿（縮放原點用錯邊），已貼回旗桿；遠方旗子有景深模糊（`farBlurOf`，越遠越糊，半徑先除以縮放再換成螢幕像素）。
  - **後花園**（取代展覽館，`app/garden/[id].tsx`＋`farm/garden-map.tsx`＋`farm/garden-art.ts`；後端 `GET /activities/:id/garden`，`routes/garden.ts`、`garden.ts`、migration 0006）：整頁是可拖曳（單指）、可縮放（雙指、＋－鈕、網頁滾輪）的地圖，右下「我的花園」回到自己，左下小地圖點一下跳過去。地球與 12 面萬國旗（裝飾，**不代表任何人的國籍**）在中央，同學花園依名次一圈一圈往外（`gardenLayout`，App 與測試共用）。**名次位置一律公開**（不再看「開放個人排行」）；**分數**只有老師、本人、或作業設定「同組互看分數」開著才給（後端控管）。顯示**本名**（`people.legal_name`，從中央「本名」欄位讀來，沒有就退回顯示名稱）。名次**每天結算一次**（`garden_ranks`，第一個打開的人觸發；當天不亂跳、當天加入的接最後；與前一天比較顯示 ▲▼）。花園外觀＝每個作業項目一株作物（已評分紅果、已送出黃花、草稿綠芽、退回橘、未開始土點）＋商店的小動物與裝飾；老師標記的優秀作品（原展覽館 `showcase`）＝右上角發光金星，點花園再點作品進 `/sub/<id>` 欣賞。LOD：縮很小畫色點、中等畫花園、放大才畫名字；只畫畫面內的花園。點自己的頭像（詳細卡）進「我的」。
  - **「我的」頁**（`app/(tabs)/me.tsx`）：上方動畫橫幅已移除；個人卡顯示暱稱、中心、獎銜、安麗編號、上手白金、上手鑽石（`Me.profile`，後端即時向中央讀、只放記憶體 10 分鐘、不存資料庫），整張點一下到中央會員中心。
  - 本機驗證做法不變（`wrangler.local.jsonc`＋種子資料，登入頁輸入 `s03` 等測試代號；`admin1` 是超級管理員）。

- **規則變更：後花園顯示每位同學的國旗（杜杜龍 2026-12-02 明確開放，取代「安麗資料只給本人看」）**：國旗依安麗會員編號開頭的國家代碼（`TW9475831` → `TW`）。**只存兩碼國家代碼**到 `people.country`（migration 0007；本人每次使用時從中央 `member_number` 更新，`refreshPerson`／`ownProfile`），**不存會員編號本身**；會員編號在中央是公開資料（用於公開網址）。後花園每座花園左上角掛該國國旗，詳細卡寫國名；沒有國家資料（還沒登入過新版）就不掛。其他安麗欄位（獎銜、中心、上手…）仍只給本人看自己的，沒有開放。
- **繳作業連結統一灰色（杜杜龍 2026-12-02）**：行動大學課程頁相簿下方的「繳作業」列，超派（`courses-view.tsx` 的 `ZONE_PALETTE.homework`）與至尊（`elder-zones.tsx` 的 `PALETTE.homework`）都是同一組灰色（淺色底 `#E3E5E8`／字 `#3A3F47`，深色底 `#2B2F36`／字 `#C9CED6`）；改一邊要同步改另一邊。

- **規則再更新（杜杜龍 2026-12-02，取代前面「後花園顯示每位同學的國旗」）**：後花園**移除所有國旗**（中央廣場的萬國旗圈、每座花園的會員國旗都拿掉），只留會旋轉的不鏽鋼地球（`SpinGlobe`，每 0.12 秒轉一點）；不再讀、不再存、不再回傳會員的國家代碼（`people.country` 欄位留著但不用，migration 0007 不能刪欄位，正式資料庫裡舊的值已清空）。安麗資料仍只給本人看自己的。交誼廳第一面旗仍依本人的會員編號國家（不變）。
- **交誼廳調整（杜杜龍 2026-12-02）**：四大基石看板再往上提（`DOWN = -12`）；功能鈕剩六顆（任務、商店、後花園、排行、證書、小屋），**圖鑑併進「任務」視窗**（任務在上、圖鑑在下，獎勵幣在任務領取）；弧形按鈕圓心比「切換作業」低 28px，兩側最下面的按鈕與「切換作業」的字、作業名牌同高。「安麗官網」四字改成與圖示同色（`#6a4a1a`）、沒有陰影。國旗滑動調鈍（`DRAG`、滾輪、滑行速度都放慢）；遠方國旗模糊大幅減輕（`farBlurOf` 最多 0.8px）。
- **切換作業＝進該作業的中央花園（後花園地圖）**：視窗每一列都是「進花園」（`/garden/<id>`），花園右上角 ✕ 回到那份作業的交誼廳（`AdaDock` 處理 `/garden/<id>`）。
- **後花園縮小時名字一直在**：縮到最小只畫色點，但名字一律顯示並跟著地圖一起縮小。
- **音效與背景音樂**：`src/lib/sound.ts`（Web Audio 現場合成，沒有音檔）；`app/_layout.tsx` 呼叫 `installSound()`。點一下＝「啵」，拖曳／滾輪＝「咻」，背景＝輕快的 C 大調五聲音階旋律＋和弦＋低音＋輕節拍（C－Am－F－G 循環，音量小）；瀏覽器規定第一次點畫面後才能出聲，分頁隱藏／鎖屏就暫停。喇叭鈕在右上角主按鈕左邊（`SoundToggle`），「我的」頁也有開關；記在 localStorage `homework.sound`。**目前只有網頁版有聲音，手機 App 版要另外加音檔（待做）**。

- **更正：「中央花園」要保留（杜杜龍 2026-12-02）**：中央花園＝學員的作業首頁 `farm/ada-home.tsx`（藍天、建築物、一塊塊花圃，左上角頭像點了進「我的」，點建築物進交誼廳）。前面「八角形空拍首頁已刪除」是誤解，已從 git 歷史救回（`/activity/<id>` 的亞達城學員又顯示它）。**「切換作業」視窗點任何一門作業（含目前這門）＝進那門作業的中央花園**（`/activity/<id>`）。進 App 第一頁仍是交誼廳；後花園（同學地圖）從交誼廳的「後花園」鈕進去。（「移除多邊形建築物、鳥瞰圖」是指後花園同學地圖不要畫建築物，不是刪中央花園。）

## 背景音樂改用上傳的音檔（杜杜龍 2026-12-02）
- 超級管理員在「我的」頁 › 管理 › **背景音樂**（`app/settings/music.tsx`）新增／刪除音樂；音檔存 R2（bucket `homework` 的 `music/<id>`），清單在 D1 `music_tracks`（migration 0008，納入每週備份），網址 `GET /music`、`GET /music/:id/file`（支援分段）、`POST /admin/music?title=`、`DELETE /admin/music/:id`（後兩者後端驗超級管理員；單首上限 20 MB；格式 m4a／mp3／aac／ogg／wav）。
- 所有人隨機播放（播完隨機換下一首、不連續重複）；**音量固定為原曲的 20%**（`lib/sound.ts` 的 `BGM_VOLUME`，用 Web Audio 增益控制，iPhone 也有效）。清單是空的或讀取失敗才退回原本現場合成的音樂。管理員新增／刪除後呼叫 `reloadMusic()`。
- 仍只有網頁版會出聲（手機 App 版待做）。
- 交誼廳：四大基石看板往下移（`DOWN = 10`）、國名往下移 14px；快速用力滑動（放手速度超過 3 排／秒）或用力滾輪會加速，最快約 24 排／秒，快時摩擦力較小。

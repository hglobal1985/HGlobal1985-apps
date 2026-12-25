# 杜杜龍規則：載入速度、部署、伺服器效能與維運

> 從 CLAUDE.md 原文搬來，內容一字未改（2026-11-22 瘦身）。動到這個領域的功能前請先讀；規則依時間順序，後面的條目常會「取代」前面的。

- **載入速度與程式整理（2026-11-21，杜杜龍授權夜間整理）**：
  ① **管理者專用的編輯工具「用到才下載」**：課程編輯（設定、章節、教材、區塊、EDM）、中心編輯面板、系列封面與「套用到全系列」、新增課程、時間軸、系列 EDM，一律從 `features/admin-parts.tsx` import（底下是 `lib/lazy-part.tsx` 的 `lazyPart`，全部經由同一包 `features/admin-bundle.ts`）；**不可**在一般頁面直接 import `course-edit/lessons`、`course-sections`、`material-sheet`、`admin/edm-manager` 等檔案，否則學員又要多下載約 200KB。新增管理者專用的大面板：在 `admin-bundle.ts` 與 `admin-parts.tsx` 各加一行。打包工具會把「被兩個以上按需下載包共用」的檔案搬回主程式，所以一定要經由同一包。驗證方式：`npx expo export --platform web` 後看 `__common-*.js` 大小（2026-11-21：836KB → 629KB）。
  ② **共用小元件搬到 `ui/`**：勾選框 `Check`（`ui/check.tsx`，也從 `@/ui` 匯出）、編輯清單的小方形按鈕 `IconButton`（`ui/icon-button.tsx`，外觀 28 但觸控範圍 44）、數字調整列 `Stepper`（`ui/stepper.tsx`）。不要再從 `course-sections`、`lessons`、`app/admin/storage` 匯入它們。
  ③ **圖示字型自動瘦身**：部署打包時（`apps/launch/scripts/embed-static.mjs` → `subset-icons.mjs`）掃描 App 原始碼裡用到的 Ionicons 名稱，只保留那些圖示（壓縮後 185KB → 41KB）。圖示名稱一律寫成字串（`name="play"`、`ok ? "a" : "b"`），**不可用程式拼出圖示名稱**（例如 `` `${x}-outline` ``），否則那個圖示會被瘦身掉變空白。
  ④ **QR Code 產生器、App 專用的檔案分享工具**改為用到才載入（`invite-button.tsx`、`lib/share.ts`）。
  ⑤ **伺服器查資料庫要「同時查」**：每次資料庫來回在台灣約 30～70ms；彼此不相依的查詢一律放進同一個 `Promise.all`，寫入用 `db.batch` 一次送出。課程頁 `courseDetail` 已從 12 趟減為 4 趟、`/me` 4→3、`/courses` 少 1 趟。新增查詢先加進現有的 `Promise.all`，不要在後面再 `await` 一次。
  ⑥ **中央查詢共用的錯誤**：`central.ts` 的 `cached()` 讓同一人同時的多個請求共用一次中央查詢；先發起的請求若被瀏覽器取消，其他請求改自己重查（2026-11-20 晚上正式站因此偶發 500）。`loadSession` 的名稱頭像查詢失敗不會讓請求失敗。
  ⑧ **開網站不重複抓資料**：共用登入檢查（`webSsoCheck`，每個分頁每 5 分鐘一次，會整頁跳到會員中心再回來）即將發生時，不做開機預先抓取（`webSsoCheckDue()`）；`cachedGet` 一般開頁面會共用「還在下載中的預先抓取」，不再重送。`useApi(null)`（訪客、沒權限）回報「不是讀取中」。訪客不送功能徽章回報（`trackFeature` 由 `setFeatureTrackSignedIn` 控制）、不讀中央審核清單。
  ⑦ 已刪除的殘留：`lib/tablet-scale.ts`（viewport 放大已停用，鎖定 1 倍改直接寫在 `index.html`，常數在 `lib/no-page-zoom.ts` 的 `VIEWPORT`）、`theme/layout.ts` 的 `textScale`、後端 `convert-to-list` API、多個沒有被呼叫的函式與匯入。
- **舊網頁切頁空白的自動恢復（杜杜龍 2026-11-22 回報：久沒用再點通知整頁空白約 10 秒）**：每個頁面（路由）是獨立的程式檔（`/_expo/static/js/…-雜湊.js`），網站每次更新檔名都會換；很久沒重新整理的舊網頁切到沒載入過的頁面，會因檔案已不存在（404）而載入失敗、畫面空白。`lib/error-report.ts` 的 `recoverFromStaleChunks()`：偵測到頁面程式檔載入失敗（script 錯誤事件，或 Promise 錯誤訊息符合 `CHUNK_FAIL`）就記錄 `chunk-load` 錯誤並自動重新載入最新版（2 分鐘內最多一次，避免無限重新載入）。每週錯誤檢查時看到 `chunk-load` 回報，代表這個機制有被觸發。若使用者仍回報久沒用會空白，先查是不是別的原因（例如手機瀏覽器凍結分頁後的網路延遲）。
- **使用統計（管理員 > 設定 > 使用統計，杜杜龍 2026-11-22）**：`/admin/usage`（有「統計分析」權限的人才看得到；入口在設定頁管理區「使用統計」，頁面 `app/admin/usage.tsx`）。匿名彙總表 `usage_stats`（migration 0113：台灣日期＋小時＋裝置 mobile／tablet／desktop＋系統 ios／android／other＋項目 visit／card_course／card_series／card_center＋卡片識別＋次數；不存會員編號與 IP）。App 端 `lib/usage.ts`：`installVisitTracking`（`_layout.tsx`，開啟記一次，背景超過 30 分鐘再回來再記）、`trackUsage`（首頁的系列卡／單張課程卡在 `series-tile.tsx` 的 `open`，中心卡在 `center-tile.tsx`；**中心頁內的卡不算**）；`POST /usage` 訪客也可、同一 IP 每分鐘最多 60 筆、格式不合就略過。頁面可選「列」「欄」兩個維度（裝置、系統、時段、每小時、日期、統計項目、卡片）做交叉表，並可篩選裝置、系統、時段、期間（7／30／90 天）；卡片名稱：課程用編號換標題、系列與中心用名稱（改名後會分開計）。**資料從 2026/11/22 起累計**。
- **使用統計頁改「點問題看答案」（杜杜龍 2026-11-22，從 5 種操作方式選定 E）**：`app/admin/usage.tsx` 最上面是 9 個現成問題（裝置比例、iOS／Android、哪個時段最多人、iPhone 用戶幾點看、手機和電腦時段比較表、哪種卡／哪張卡最多人點、平板最常點的系列卡、這週比上週），一次展開一題，每題＝一組固定查詢＋一句白話答案＋長條或表格；新增問題只要在 `QUESTIONS` 加一筆。最下面「自己組合（進階）」＝原本自選列、欄、篩選的交叉表（`Custom`）。後端 `/admin/usage` 不變。
- **分頁程式檔預先載入，避免點通知／課程／學習中／設定第一次空白（杜杜龍 2026-11-22 回報：進通知常整頁空白，重進第二次才正常）**：網頁版每個頁面是獨立程式檔（見上一條），底部分頁第一次點進去才下載，手機網路慢時畫面整頁空白（沒有任何讀取畫面）；第二次因為已下載所以正常。`app/_layout.tsx` 的 `warmTabChunks()`：網頁版開站 2.5 秒後用 `router.prefetch` 把 `/notices`、`/courses`、`/learning`、`/me` 的程式檔先載好（不切換畫面、不抓資料，已用 Playwright 驗證只多下載四個檔案、網址不變）。新增底部分頁時要把它加進這個清單。
- **使用統計排除管理員（杜杜龍本人）操作（杜杜龍 2026-11-23）**：杜杜龍自己的操作（電腦、手機、平板、未登入、無痕、切換測試帳號、超級管理員）預設不列入使用統計；統計頁最上方勾「包含管理員操作」（預設未勾）才算進來。判斷分三層，任一符合就記成 `admin=1`（`usage_stats.admin`，migration 0114，舊資料已清掉重來）：① 這次請求是管理員帳號（`role=admin` 或 `super_admin`）；② 裝置記號：管理員在該瀏覽器／手機登入過，App 存 `learn.usage.owner`，之後回報都帶 `owner:1`（`lib/usage.ts` 的 `markOwnerDevice`，由 `state/session.tsx` 在管理員登入時呼叫）；③ 網路位置：管理員用過的網路存成加密比對碼（`usage_owner_nets`，SHA-256 前 12 bytes，IPv6 只看前 64 位元，不存原始 IP），30 天沒再用管理員登入就失效，用來認出「同網路、未登入或無痕」的本人。杜杜龍同意此做法（家中網路只有本人使用）；若本人改在多人共用網路（中心 Wi-Fi）操作，同網路的一般會員也會被排除，那時要重新評估第 ③ 層。查詢 API：`/admin/usage?...&admin=1`＝含管理員。
- **Cloudflare 帳號方案（杜杜龍 2026-11-26 告知）**：一直是 Workers 付費方案（US$5／月），不是免費方案。所以 AI 辨識超過每日免費額度的部分可以直接付費計算（單價見 `ai-models.ts`），評估費用時不必再問杜杜龍「是不是付費方案」；要一次跑完大量辨識時，只要到 設定 › AI 模型 關掉「僅用免費額度」與每日上限即可。
- **使用統計加「相簿操作習慣」（杜杜龍 2026-11-26）**：新增統計項目 album_open／album_folder／album_photo／album_search／album_sort／album_info／album_share／album_download／album_move（`usage.ts` USAGE_KINDS；target 只記操作種類或類別名稱，不記搜尋內容、不記會員）。埋點：`lightbox-library.tsx`（打開、資料夾、搜尋、排序、移動）、`edm-viewer.tsx`（看單張、資訊、分享、下載）、`lightbox-grid.tsx`（複選分享／下載）、`block-album.tsx`（移動）。統計頁（admin/usage.tsx）加相簿統計項目、快速看「相簿操作」與 10 個相簿常見問題。
- **使用統計「本人裝置」登記＝裝置特徵＋網路位置兩個都符合（杜杜龍 2026-11-26：這台 iPad Air 的操作一律算本人，即使無痕、沒登入；後來要求改掉「只比對同裝置特徵」的粗暴做法）**：使用統計頁最上方（只有超級管理員）「本人裝置」卡：在要算本人的裝置上按「登記這台裝置與目前網路」，存「裝置特徵」（螢幕短邊x長邊@像素比:系統:類型，例 `820x1180@2:ios:tablet`，`lib/usage.ts` 的 `deviceFingerprint`）加「目前網路的比對碼」（`netHash`，SHA-256 前 12 bytes、IPv6 只看前 64 位元，不存原始 IP）到 `ui_settings` 的 `usage_owner_devices`（`{fp,label,at,nets[]}`，每台最多 5 個網路，可移除）。`POST /usage` 帶 `fp`，後端 `isOwnerDevice(db, fp, ip)` **特徵相同且網路是登記過的才算本人**，記成 `admin=1`（第 ④ 層；與帳號、裝置記號、自動學習的管理員網路並列），統計預設不含、勾「包含管理員操作」才列入。**瀏覽器拿不到網卡（MAC）位址**，無痕模式也沒有可持久的識別碼，所以用這個組合：別人的同型號裝置在不同網路不會誤認，別人在同網路但不同型號也不會誤認。限制：換到沒登記過的網路（手機熱點、別的 Wi-Fi）認不出，要在那個網路再登記一次；登記的是多人共用 Wi-Fi 時，同網路同型號的別人裝置仍可能被誤認；登記前的舊資料不回頭改標記。API：`GET／POST /admin/usage/devices`、`POST /admin/usage/devices/remove`（超級管理員）。（先前只比對裝置特徵的登記沒有網路資料，需要重新登記一次。）
- **後端 API 拆檔（杜杜龍 2026-11-27）**：原本 9000 行的 `apps/launch/src/api.ts` 拆成 `api-core.ts`（共用函式、型別、權限檢查；全部 export）＋ `routes/*.ts`（10 個功能檔：system 系統、my 我的、courses 課程、orders 報名與審核、centers 中心、media 圖片與相簿、recipes 食譜、sync 同步匯入、admin-courses 課程管理、admin 其他管理）＋ `api.ts`（組合總路由表 `routes`、`handleApi`；`export * from "./api-core.ts"` 讓舊的 import 照常可用）。拆檔時用 301 個範例網址比對過「每個網址由哪個處理」與拆檔前完全相同，283 項測試全過。多個 AI 同時開發時各改各的功能檔，比較不會撞在同一個檔案。新功能可以新增一個 routes 檔，再加進 `api.ts` 的清單。
- **不採用 GitHub 自動部署（杜杜龍 2026-11-27 決定）**：曾做過「合併進 main 就由 GitHub 自動部署」，但每次要等檢查 3～5 分鐘，杜杜龍常有很多小修改，累積起來太久，所以拿掉（deploy-*.yml 已刪除）。維持 AI 在本機跑完型別檢查與測試後自己合併、自己部署（安全檢查照舊）。杜杜龍同一時間只用一個 AI 開發。**不要**在 GitHub 設定「main 必須通過檢查才能合併」（會讓每次合併都要等）。只請杜杜龍勾 Settings › General › Pull Requests 的「Automatically delete head branches」（合併後分支自動刪除）。
- **分支清理（杜杜龍 2026-11-27）**：`.github/workflows/cleanup-branches.yml` 每週一自動刪除「內容已在 main、3 天沒動、沒開 PR」的分支；手動執行時可勾「全部清除」（除了 main 與還開著的 PR 全刪，杜杜龍確認所有功能都已上線時才用）。
- **migration 編號檢查**：自動檢查（checks.yml）會跑 `packages/server-shared/deploy/homework-migrations.mjs`，每款 App 的 migration 編號重複或檔名格式不對就擋下。已套用的歷史撞號（launch 0088）列在 `HISTORICAL` 放行，不可改它的檔名。
- **後端共用核心也拆檔（杜杜龍 2026-11-27，接著上一條）**：`api-core.ts` 原本 3900 行，再依功能拆成 `apps/launch/src/core/` 8 個檔（base 基礎型別與小工具 407 行、courses 課程、course-admin 課程管理權限與教材檔案、orders 報名與審核、series 系列套用與小編 EDM、media 封面相簿、course-fields 課程欄位與建立課程（原 library.ts，2026-12-15 移除我的書櫃後改名）、keywords 關鍵字／審核群組／留言板），每檔 300～850 行；`api-core.ts` 只剩 `export *` 轉出，舊的 import 都不用改。core 檔之間互相 import（循環引用），所以**不要在 core 檔的最外層用別的 core 檔的變數做初始化**（例如 `const X = new Set(另一檔的常數)`），要用就包在函式裡；函式互相呼叫沒問題。驗證：型別檢查、283 項測試、Worker 本機實際啟動回應正常。
- **稽核紀錄保存 3 個月（杜杜龍 2026-11-27）**：`apps/launch/src/audit-retention.ts` 的 `pruneAuditLog`（排程每 10 分鐘，每次最多刪 2000 筆）刪除 90 天前的 `audit_log`。**永久保留**：付費相關（`target_type = order` 或 `order.*`：報名、繳費、取消、匯出、看本名）與站內留言（`comment`／`comment.*`）。新增會用到稽核紀錄的功能時，要確認它需要的紀錄不會在 3 個月後被刪掉（需要永久保留就加進這兩類，或改函式的例外條件）。
- **站內通知保存期限（杜杜龍 2026-11-27 授權 AI 決定）**：已讀的通知保存半年（180 天）、沒讀過的保存一年（365 天），排程自動刪除；**付費相關**（連到 `/orders`、`/admin/orders` 的通知）永久保留。行動大學 `audit-retention.ts` 的 `pruneNotifications`；繳作業系統在 `apps/homework-api/src/api.ts` 的 `scheduled`（同樣的天數，沒有付費功能所以沒有例外）。
- **套件安全漏洞提醒（杜杜龍 2026-11-27，生態系統功能 dependency_alerts）**：`.github/dependabot.yml` 每週一（台北 09:00）檢查 npm 套件與 GitHub Actions，自動開修正 PR（minor／patch 合成一個 PR、最多同時 5 個）。修正 PR 一樣要通過型別檢查與測試才合併，部署照一般流程；不可為了過關而關掉檢查。中央「系統功能」頁的設定與串接指令（三、18）是這條的來源。

## 截圖測試已永久刪除（杜杜龍 2026-11-28）
- 「主要畫面自動截圖測試」功能（每日 workflow、截圖腳本、`screenshots.json`、`screenshot-diff` Issue）已整個刪除，**不要再做、不要再加回來**。

## 播放與載入速度
- **播放起播速度與讀取瓢蟲（杜杜龍 2026-12-04）**：安卓手機按播放要等 20 秒以上、播幾秒又卡：`engine.web.ts` 的 hls.js 改為從最低畫質起播（`startLevel:0`）、畫質上限跟播放視窗大小（`capLevelToPlayerSize`）、緩衝縮到 20 秒；清單列的 `NowPlayingIcon` 在讀取中（按下去到開始播放之前）顯示 `LoadingLadybug`，與影片下方控制列一致。實機速度未驗證。
- **播放預熱（杜杜龍 2026-12-04）**：`engine.web.ts` 開 App 後 1.5 秒預先下載 hls.js 並對 stream.mux.com 預先連線，縮短手機按播放到出畫面的等待。實機速度未驗證。
- **迷你播放器換教材後回封面、自動播放重試（杜杜龍 2026-12-04）**：①`app/course/[id].tsx`：stayMini 狀態下，頁面「離開過頂端再回到頂端」就解除 stayMini，播放器回到封面位置；②`engine.web.ts` `tryPlay`：自動播放失敗最多重試 4 次（MANIFEST_PARSED 與 canplay 都會觸發），使用者按暫停就停止；全失敗且被擋才提示「請再按一下播放鈕」。實機未驗證。
- **播放器內讀取瓢蟲與等待診斷（杜杜龍 2026-12-04）**：`player-layer.web.tsx` 在影片畫面正中央（大播放器、迷你播放器、小圓圖）疊 `LoadingLadybug`，轉到真的開始播放（`playing` 事件）才消失，`loadedmetadata` 不再清掉 loading。`player/perf.ts`：網址加 `?perf=1` 開啟診斷，播放開始時顯示「授權／清單／畫質表／首段／開始」累計秒數（`?perf=0` 關閉），用來找安卓慢在哪一段。
- **安卓起播空窗（杜杜龍 2026-12-04 實測）**：診斷顯示首段 1～2 秒就到，但「開始播放」拖 2～14 秒；`engine.web.ts` 的 `loadedmetadata` 不再對 hls.js 影片強制 `currentTime = start`（hls.js 已用 `startPosition`，重複跳轉會丟掉剛抓的片段）；`?perf=1` 診斷新增「元資料／呼叫播放／重試N／被拒X／可播」。
- **安卓起播看門狗（杜杜龍 2026-12-04）**：電腦上用 6 倍慢速 CPU＋慢速網路模擬，「首段下載完→開始播放」只要 0.1～0.3 秒，安卓實機卻常拖 4～14 秒，判定是安卓 Chrome 自己的播放環節。`engine.web.ts`：影片元素 `preload="auto"`（避免安卓讀完影片資訊就讓解碼器休眠）；hls.js 加 `maxBufferHole:0.5`、`highBufferWatchdogPeriod:1`、`nudgeMaxRetry:6`；`startDog` 起播看門狗每 0.7 秒檢查到真的播放為止（最多 25 秒）：還在暫停就再呼叫播放、卡在片段前的小空隙就跳過、資料已下載卻不動就原地重新定位。`?perf=1` 診斷只記本次載入的事件，另加「放入緩衝／停滯／休眠／跳轉／狀況:hls非致命錯誤／看門狗動作」。
- **深度健康檢查：切頁不再一直轉圈（杜杜龍 2026-12-04）**：
  ① **伺服器擺放位置**：`wrangler.jsonc` 開 Smart Placement（`placement.mode = smart`）。台灣使用者原本被新加坡（SIN）機房處理，離資料庫遠、每趟多等；量測 SIN `/courses` 約 0.42 秒、香港 0.1 秒。
  ② **公開資料不查身分**：`api.ts` 的 `NO_SESSION` 清單裡的網址不呼叫 `loadSession`（不必等會員中心）。新增「不需要知道是誰」的公開 GET 時加進清單；**會用到 `ctx.session`、`requireMember` 的不可加**（例如 `/centers`、`/center-names`、`/center-info`）。課程網址查詢 `/short-links/縮寫/名稱` 已加入，且系列／中心縮寫改為一次同時查。
  ③ **畫面設定快取**：`ui-config.ts` 的 `loadConfig` 在同一個伺服器執行個體內記 10 秒（回傳複本，`saveConfig` 會清掉），不再每個請求都讀資料庫。
  ④ **圖片先查快取**：`/media/pub` 一進來先用網址（key＋v＋w＋縮圖設定）查 Cloudflare 快取，命中就直接回，不再先查資料庫與 R2；原圖（≤20MB）也放進快取。
  ⑤ **前端 `useApi`（`state/session.tsx`）**：第一次進頁面 10 秒內抓過就直接用；**回到頁面（切分頁、返回）30 秒內抓過的不重抓**（以前每切一次就整批重抓）；資料異動（`invalidate`）時只有目前在最上層的畫面立刻重抓，其他畫面記成「過期」、回到那頁才重抓；換帳號一定重抓。**修掉一個大錯**：要等登入才知道網址的資料（通知、通知鈴、中央審核、職務權限…，path 從 null 變成網址）以前會被跳過、要等 12 秒「卡住自動重抓」才出現（錯誤紀錄裡大量 `讀取超過 12 秒`、`seq:0` 就是這個）；現在 path 一變就抓。
  ⑥ **內容沒變就不重畫**：`api/client.ts` 的 `cachedGet` 背景更新回來的內容與手上的一模一樣時，沿用原本的資料物件（React 不會整頁重畫）；快取最多 300 筆、最近用過的留著。
  ⑦ **開機不用等**：`state/session.tsx` 把上次登入的會員資料存在本機（`hglobal:learn:last-member`，**不存獎銜與徽章等 Amway 資料**），開 App 先用它畫面、背景再向伺服器確認（離線時也先用它）；`state/ui-config.tsx` 的畫面設定也存本機（`hglobal:learn:ui-config`），開站直接套用，背景更新且內容沒變不重畫。
  ⑧ **自己寫讀取的頁面也要「看過先顯示」**：課程網址縮寫含數字（例如 `/136/…`）時會先查「會員清單」再查課程；現在同時先查課程網址，查到是課程就記住（`hglobal:learn:course-urls`），下次直接開課程。新增頁面若不用 `useApi`、自己 `api()` 讀資料，也要照這樣做，不要每次進來都從讀取動畫開始。
  ⑨ 健康檢查結果：7 天內伺服器沒有 5xx 錯誤；前台錯誤回報幾乎都是 ⑤ 的「讀取超過 12 秒」。量測方式：Cloudflare Workers Observability 查詢 API（`$workers.event.path` 分組、`median`／`P90` 的 `$workers.wallTimeMs`）。實機感受未驗證，請杜杜龍實際切頁比較。

## 架構健康檢查（2026-12-04）
- **用不到的程式要刪**：沒有任何畫面使用的元件與函式（這次刪了 `course-row.tsx`、`elderZoneOf`、`splitExtras`、`expandQuery`、`BADGE_ICONS`、`groupByDay`、`nonceHash`）直接刪除，不要留著「以後可能用」。
- **只有少數功能才用到的大套件，一律用到才下載**（`await import("套件")`），不要放在檔案最上面的 import：例如照片 EXIF 讀取（`exifr`，約 76KB）只在上傳照片時下載，每次開網頁共用檔小了約 77KB。新增套件前先想：是不是每個人開網頁都需要？不是就動態載入。
- **前端純函式有自動測試**：`apps/mobile/tests/*.test.ts`（`npm test -w @learn/mobile`，GitHub 自動檢查也會跑），目前涵蓋搜尋（模糊比對、日期寫法、關聯詞）。改這些函式要一起跑測試；新增不依賴畫面的規則函式時順手加測試（import 要寫 `.ts` 副檔名）。
- **後端大檔已再拆小（杜杜龍 2026-12-04）**：原則是**只搬位置、不改內容**，單檔超過約 700 行就照這個做法拆。
  - 網址檔：把連續的一段網址搬到新檔，在原本的陣列裡用 `...新陣列,` **原位展開**，比對順序完全不變。`routes/media.ts` → 另有 `media-albums.ts`（封面輪播與相簿）；`routes/admin-courses.ts` → 另有 `admin-lessons.ts`（章節與教材、音訊、課程 EDM／封面、教材圖）、`admin-brands-series.ts`（品牌標誌、系列設定與排序、專區搬移）、`admin-keywords-roster.ts`（關鍵字、系列 EDM、報名名單、系列套用、審核台）。新增網址放進主題相符的檔；順序有關係的（例如同一個網址的 GET／POST、較寬的規則要排在後面）放在同一檔、照原本前後。
  - 中央串接：`central.ts` 仍是**唯一的匯入入口**（其他程式一律 `from "../central.ts"`，它會全部轉出），內容分到 `central-base.ts`（網址、對中央的請求、背景工作、計時、記憶體快取）、`central-member.ts`（名稱頭像、獎銜、資料完整度、欄位定義）、`central-staff.ts`（中央審核佇列、職務）、`central-profile.ts`（獎銜選項與徽章、資料補填與寫回、建議詞、職稱）、`central-lookups.ts`（服務金鑰查詢：信箱、上手、真實姓名、中心、分享者獎銜）。子檔只能互相引用或引用 `central-base.ts`，**不可反過來 import `central.ts`**（會循環載入）。`INTEGRATED_VERSION` 仍在 `central.ts`。
  - 驗證方式：拆之前、拆之後各列出全部網址（方法＋規則＋順序）比對一模一樣（這次 330 條），`central.ts` 原有的 56 個對外名稱全部還在，再跑型別檢查與全部測試。

- **暗色模式重新整理不閃白（杜杜龍 2026-12-07）**：`apps/launch/scripts/embed-static.mjs` 在網頁 `<head>` 最前面注入 `color-scheme` 與 `#hg-bg` 底色（淺色 #F8F6EF／深色 #121515，跟著手機深淺色），瀏覽器第一格畫面就是正確底色；改 tokens 的 background 時這裡也要一起改。

- **D1 一個查詢最多 5 段 UNION（杜杜龍 2026-12-07 差點出事）**：正式 D1 的 `SELECT … UNION SELECT …` 超過 5 段會整個請求失敗（`too many terms in compound SELECT`），本機 SQLite 沒有這個限制。公開圖片 `/media/pub` 的「使用中」檢查已經 5 段，新增圖片來源（例如分享者人物照）要放在後面「依檔名開頭另外查」的分支，不能再接 UNION。測試資料庫（`tests/sqlite-d1.ts`）已模擬這個限制（一個查詢超過 4 個 UNION 就丟錯），測試會直接抓到。


## 深度健康檢查（2026-12-08，杜杜龍授權全權處理）
- **量測方式**：伺服器紀錄用 Cloudflare Workers Observability 查詢 API（依 `$workers.event.path`／`$workers.event.response.status`／`$metadata.level=error` 分組，3 天約 5 萬次請求）；資料庫用 `npx wrangler d1 insights learn-v2 --timePeriod 3d --sort-type sum --sort-by time --json`（最耗時／讀最多列的查詢）；打包內容用 `npx expo export --platform web --source-maps` 後逐模組統計；每支 API 要來回資料庫幾趟用 `apps/launch/tests/_rounds.prof.ts`（每趟人工延遲 40ms，可用 `DUMP_DIR=` 指到從正式站讀出的內容資料表 JSON，用真實規模量；**會員、報名、通知等個資表不要拿**）。每趟來回約 40ms，趟數就是 API 的底線速度。
- **偶發 500 的根因（我 12/4 加的畫面設定快取）**：`ui-config.ts` 的 `loadConfig` 以前把「讀取中的 Promise」存進記憶體給下一個請求等；Workers 的 Promise 只能在建立它的請求裡完成，原請求一結束（瀏覽器切頁取消）它就永遠不會完成，同一個伺服器執行個體上搭便車的請求一起 500（12/7 兩次：ui-config、albums、library/mine、my-lists 同一秒，附帶「flush emails／flush pushes This promise was created by a request that has since ended」）。**規則：模組層級的快取只存「已經讀完的結果」，不存 Promise 給別的請求等**（`central-base.ts` 的 `cached()` 有「等別人失敗就自己重查」的保護，可保留）。測試 `tests/ui-config-memo.test.ts`。
- **圖示引入一律寫 `import Ionicons from "@expo/vector-icons/Ionicons"`**：從 `"@expo/vector-icons"` 根引入會把十幾套圖示字表（MaterialCommunityIcons 一套 185KB、FontAwesome、MaterialIcons…共約 470KB）打包進共用程式檔。修正後 `__common` 1.52MB → 1.09MB（壓縮後約 −115KB）。護欄：`apps/mobile/scripts/check-icon-imports.mjs`（接在 `npm run typecheck -w @learn/mobile` 後面）。寰宇繳作業系統的 `MaterialCommunityIcons`（`homework-app/src/farm/ui.tsx`）是它自己在用，不受影響。
- **舊網頁找不到新的頁面檔會自動重新載入最新版（含畫面接住的錯誤）**：正式站 3 天有 12 次 `AsyncRequireError: Loading module …js failed`，以前只停在「這個畫面暫時出了點問題」，因為錯誤是被畫面（根 `ErrorBoundary`、`lazyPart` 的 `LoadGuard`）接住，不是 Promise 錯誤，原本 `unhandledrejection` 的自動恢復抓不到。現在兩處都呼叫 `lib/error-report.ts` 的 `reloadIfStaleChunk(error)`（符合頁面檔載入失敗才重新載入，2 分鐘內最多一次）。
- **純統計／已讀的寫入不再補寄 Email、補推播**：`api.ts` 的 `NO_NOTICE_WRITE`（`/usage`、`/usage/owner`、`/course-views`、`/series-views`、`/center-views`、`/client-errors`、`/notifications/…/read`、清單的 `/view`、`/cover-media/…/view`）不會產生通知，所以不必每次多查幾趟資料庫（3 天約 3000 次）。**新增「會發通知」的寫入網址不可放進這個清單**。測試 `tests/no-notice-write.test.ts`。
- **清除沒用到的程式**：程式檢查警告 49 → 2（`engine.web.ts` 的 `pipActive`、`selfSlave` 是播放核心裡只寫不讀的旗標，風險大於好處先保留）。
- **第二批（2026-12-08）：不是每個人都會打開的大畫面一律「用到才下載」**：
  - 看圖放大視窗裡的「相簿資料夾」「圖片資訊」（連帶食譜專區、食譜編輯、相簿管理）改走 `features/courses/lightbox-parts.tsx`（`lazyPart`＋`lightbox-bundle.ts` 整包）；食譜頁 `recipe-page.tsx` 也從這裡取，不可直接 import `recipe-zone`／`recipe-editor`／`lightbox-library`／`edm-info`。
  - 「完善個人資料」面板（約 23KB，資料齊全的人一輩子不會開）走 `features/profile-prompt-parts.tsx`；`useProfileGate` 判斷會彈出時先 `preloadProfilePrompt()`。至尊模式頁也從這裡取。
  - 協助窗口編輯面板（`assist-parts.tsx` 的 `AssistEditSheet`）、短網址面板與 YouTube 同步命名欄位（`admin-parts.tsx` 的 `ShortLinkSheet`／`AppPlayerCheck`／`SyncNamingFields`）也改成用到才下載；YouTube 的命名常數 `TITLE_ONLY`／`UPLOAD_DATE` 抽到 `course-edit/youtube-format.ts`（管理頁只要字串，不必載入整個面板）。
  - **為什麼一定要「整包、從同一個入口」**：打包工具會把「被兩個以上按需下載包（或路由頁）共用」的檔案搬回每個人都要下載的共用檔（`__common`）。這次發現 `short-link-sheet`／`youtube-import`／`assist-edit`／`recipe-editor`／`album-admin` 就是因為「管理頁路由」與「課程編輯整包」各 import 一份而被搬回去。新增這類畫面時，所有使用處都要走同一個 `lazyPart`；改完用 `npx expo export --platform web --source-maps` 後逐模組統計確認沒被搬回去。
  - 共用檔 `__common` 1.09MB → 0.97MB（壓縮後約 −12KB）、另外拆出的包 `lightbox-bundle` 68KB（壓縮後 16KB）、`profile-prompt` 24KB。至尊模式畫面（`elder-search`、`elder-course`，約 50KB）沒拆：模式切換是畫面一出現就要用，拆了長輩會多等一趟，風險大於好處。
- **縮圖挑尺寸容許 10% 誤差**（`lib/thumb.ts`）：線上縮圖只開 320、960 兩種寬度，166px 寬的小卡片需要 332px，原本不容許誤差，被迫抓 960 的大圖（首頁圖片 35 張共 1.2MB）；現在 ≥ 需求 90% 的最小尺寸就用，小卡片改抓 320（放大 4% 肉眼看不出）。
- **第三批（2026-12-08）：資料庫來回趟數**（量測工具 `apps/launch/tests/_rounds.prof.ts`，現在 `-v` 會標出每個查詢是第幾趟（R0、R1…同一趟＝同時送出）與是哪個函式發出的，找「一個等一個」的串接一眼就看得出來）：
  - `loadBlocks`（`core/base.ts`）原本「區塊 → 品牌 → 區塊照片數 → 來源封面」四個查詢一個接一個，其中前三個互不相依，改成同時送出；課程詳情與課程清單先開始查品牌、傳給 `loadBlocks`（`brandsP` 參數），同一個請求不再查兩次品牌。
  - `courseDetail`（`core/course-admin.ts`）：分享者資料、連結區塊、報名資格三組一起送出；來源課程的附件連結、區塊照片、來源鎖定狀態三組一起送出；`ctx.brands／blocks／centerSlugs…` 提前放好（`lockStateOf`、`summarize` 會讀）。清單類（品牌資訊卡）課程 10～12 趟 → 5～6 趟，一般課程 4～5 趟 → 2～4 趟。
  - `/me/achievements`（`achievements.ts`）：以前 78 個獨立查詢（Workers 同時只能開 6 條連線，實際排成十幾批），改成每種條件一句、全部合成一次 `db.batch`，只有「系列全部學完」條件才多一趟：78 個查詢 → 4 個、3 趟。**新增徽章條件類型要加進 `plan()`**，不要再各自送查詢。
  - **改查詢順序前後一定要比對輸出完全一致**：`tests/_equiv.prof.ts`（全部課程詳情＋清單，訪客／學員／管理員，用正式站內容資料表）、`tests/_equiv_ach.prof.ts`（造一批學習紀錄後算全部徽章）；改動前（`git stash`）與改動後各跑一次、`cmp` 比對。這次兩份都一模一樣（405 筆、147 枚徽章）。
  - 共用按鈕 `packages/ui/src/ui/button.tsx`：標籤太長時在按鈕內以「…」截斷，不再超出按鈕兩側被切掉（統計頁「登記這台裝置與目前網路（電腦 電腦・390x844@1）」就是這樣壞掉；現在裝置名稱另放一行）。
- **第四批（2026-12-08）：搜尋索引與成功之路再少幾趟**：
  - `/search-index`（`routes/system.ts`）：獎銜階梯（`ranksP`）與主查詢同時送出；自動帶出的獎銜頭銜（`autoSharerInfo`）與分享者人物照（`sharerPhotos`）同時送出，訪客 4 趟 → 2 趟。
  - `/my/success-path`（`routes/sharers.ts`）：先查本人綁定的名字，沒綁定直接回空；有綁定才同時查「分享者索引」與「全部課程」（兩者互不相依），再比對。原本分享者索引、課程清單一個接一個。
  - 用 `tests/_equiv.prof.ts` 前後比對輸出（現在也包含 `/search-index` 與綁定學員的 `/my/success-path`）：411 筆完全一致。
  - **還沒解、不要硬解**：`/search-index` 與課程詳情在冷的伺服器執行個體上仍要等 1.7～3.8 秒，是因為向中央查獎銜／頭銜（服務金鑰＋整批查詢）。隱私規則不准把 Amway／會員資料存進資料庫或 KV，只能放記憶體短暫快取；用「逾時就略過」會讓多數請求少了獎銜頭銜，所以先不動。若要再快，只能請中央提供「一次給整批、回應更快」的介面（要問杜杜龍，不可自行改中央）。
  - **更正（2026-12-08，中央 2026-12-09.9 加了 Server-Timing 之後分段量）**：上面「冷的要等 1.7～3.8 秒」主要是**美國連線**（含 AI 在雲端測試用的機器）。行動大學與中央的資料庫都在亞太區（APAC），台灣使用者的請求由新加坡機房處理：搜尋索引 3 天實測台灣 p50 約 0.39 秒、p90 約 1.0 秒；美國 p50 約 1.8 秒。從美國呼叫時中央每次處理約 0.48 秒（中央要跨太平洋查自己的資料庫），在新加坡只要 40～60 毫秒。**以後量速度要依國家／機房分組看**（Observability 依 `$workers.event.request.cf.country` 或 `.cf.colo` 分組），不要拿雲端測試機的數字當使用者體感；伺服器紀錄搜尋 `central-timing` 可看每次向中央的總時間與中央處理時間。
  - **中央回報「換 Token 在美國東岸機房（IAD）要 0.48 秒」的查證（2026-12-08）**：逐筆用 rayId 對照伺服器紀錄，8 筆慢的（`central=470～500 cold`）全部來自 AI 在美國雲端測試機發出的請求（curl、無頭瀏覽器，國家 US、機房 IAD）；同時段 10 筆台灣真實使用者（Android 手機，國家 TW）全在新加坡機房執行，中央處理 6～16 毫秒、總共 17～40 毫秒。全部都是一般網頁請求，**排程工作（每 10 分鐘）沒有呼叫中央**。所以不改放置設定：不要為了美國的測試流量把 Worker 用 `placement.region` 固定到某一區（行動大學與中央的資料庫都在亞太，固定錯區反而會拖慢台灣使用者），維持 `placement: { mode: "smart" }`。以後量速度要排除自己的測試流量（看 `$workers.event.request.cf.country`）。
  - `/usage` 寫入已是 2 趟的底線（讀登入狀態＋寫一筆），不必再改。
- **畫面巡檢方法（本機 `wrangler dev` 走 demo 登入）**：用 Playwright 把全部管理頁與主要頁面以手機 390、平板 820 各開一遍，自動標出「橫向溢出、元素超出畫面、顯示升級中、整頁空白、主控台錯誤」；另外手動看手機／平板直橫／電腦的總覽圖。**元素超出畫面**的判斷要排除 `position: fixed` 與有橫向捲動的外層（排除後才不會誤報）。這次 44 個頁面只抓到上面那一個。
- **還能再做、尚未做的建議**：正式站縮圖設定（設定 › Cloudflare 即時縮圖）目前只開 320、960 兩種寬度，全寬的大卡片（358px 寬、需要約 640px）被迫抓 960；若再勾選 640 或 480，整頁圖片還能再省約 20～30%（每多一種寬度，每張圖每月最多多一次縮圖額度，目前上限 5000／月，勾選前先看額度使用量）。
- **統計裡的國碼一律補中文（杜杜龍 2026-12-08「國碼我看不懂」）**：國家／地區一律顯示「台灣（TW）」這種格式，唯一一份＝`apps/launch/src/country-name.ts` 的 `countryLabel()`（執行環境內建的繁體中文地區名稱，查不到用備用表，XX＝未知、T1＝Tor 匿名網路）。已套用：統計分析的「國家／地區（近 30 天）」「網頁瀏覽：國家／地區」（`cf-stats.ts`）、影片的「國家／地區分布」（`mux-stats.ts`）。之後任何統計要顯示國家，一律用它。
- **合併前在本機跑 CI 同一套檢查（杜杜龍 2026-12-09，main 的 CI 曾因此紅燈）**：跑 `npm run check:all`（`scripts/check-all.mjs`，2026-12-25 加）就是同一套；GitHub 從 2026-12-25 起只在每天晚上總檢查一次。步驟照 `.github/workflows/checks.yml`，**包含 App 的單元測試 `npm test -w @learn/mobile`**（不只型別檢查）。App 測試是用 node 直接執行 `apps/mobile/tests/*.test.ts`，看不懂 `@/` 簡寫：被測試的檔案（例如 `center-list-ids.ts`）要用到共用常數時，一律用相對路徑直接匯入 contract 分檔（例如 `../../../../launch/src/contract/media-misc.ts`），不可寫 `@/api/client`。

## 深度健康檢查（2026-12-12，杜杜龍授權全權處理）
- **這次怎麼查**：①四個專案的型別檢查、程式風格檢查、全部自動測試（行動大學後端 415、前端 18；繳作業後端 35、前端 6）。②正式站近 3 天的伺服器紀錄（Workers Observability 查詢 API；**分組統計一次只放一個計算**，同時放 count＋median＋p90 會回空的；要算每支網址的中位數就抓事件（`view: "events"`、`$metadata.type = cf-worker-event`，一次最多 2000 筆）自己算，並依 `cf.country` 只看台灣）。③本機 `wrangler dev`＋Playwright 把 87 個頁面用「超級管理員／學員／訪客」×「手機 390／平板 820／電腦 1280」共 435 次開啟，自動標出頁面錯誤、空白、升級中、橫向溢出、元素超出畫面、API 錯誤。④Playwright 逐步實測面板接續與瀏覽器上一頁。⑤帶原始碼對照表打包（`expo export --source-maps`），逐檔統計共用程式檔。
- **正式站紀錄的發現與處理**：
  - **伺服器 500：個人頁 `/people` 1 次**。原因是服務憑證（`packages/server-shared/src/central-service.ts` 的 `token()`）把「換發中的 Promise」放在模組層級給別的請求等——Workers 的 Promise 只能在建立它的請求裡完成，原請求被取消後，搭便車的請求會丟錯。已改成「等別人最多 1.5 秒，等不到或丟錯就自己換一次」。**同一類寫法一併修**：登入公鑰（`central-verify.ts` 的 `loadKeys`，等不到會變成「登入失效」）、人名查詢（`central-people.ts` 的 `lookupPeople`）。**規則再強調一次：模組層級不可以放 Promise 給別的請求無條件等待；一定要有逾時＋失敗自己重做。**
  - **伺服器 500：圖片 `/media/pub` 24 次（12/9 兩個時段）**。雲端儲存回「內部錯誤，請再試一次」；讀取改成失敗後等 0.2 秒再讀一次。
  - **前台當機「React 錯誤 185」6 次（12/11 晚上，課程頁）**：已在 12/11 的 #1326 修掉（留言框高度連鎖增長），之後沒有再出現，這次只確認。
  - 其餘是預期的：部署後舊網頁找不到新檔（會自動重新載入）、影片截圖排程抓不到的影片。
- **速度（台灣使用者，中位數）**：一趟資料庫來回約 90 毫秒。這次把一個接一個等的查詢改成同時送出：`/people`（0.68 秒，約 12 趟）、`/locker/mine`（0.66 秒）、`/locker/view`（0.5 秒）。做法是「先把互不相依的查詢都送出去拿到 Promise，用到的地方再 `await`」，並替每個先送出的 Promise 掛上空的 `.catch`（前面的步驟提早 `fail()` 時才不會留下沒人接的錯誤）。圖片 `/media/pub` 的快取經實測有效（第二次起伺服器處理 16～59 毫秒）。觀看進度 `/watch` 是背景寫入，使用者不用等，沒有動。
- **逐頁巡檢的發現**：435 次開啟沒有頁面錯誤、空白或橫向溢出。只有三個管理頁沒有在畫面上檢查身分（後端本來就會擋，資料沒有外洩）：`admin/thumbnails`（訪客看到「網站正在升級中」）、`admin/libraries`、`admin/synonyms`（看到空的設定畫面）。前兩頁補上 `canUseSuperPage`，`admin/synonyms` 是舊網址，改成直接轉到「搜尋與 AI 設定」。**新增管理頁一定要在畫面最外層先判斷身分，不可以只靠 API 回錯誤。**
- **面板與上一頁的根本修正**：見 `docs/rules/ui-modules.md`「面板／全螢幕視窗『關一個、接著開另一個』」。
- **頁尾留白**：`ui/screen.tsx` 依右下角浮動鈕多留空白（只有＋或只有回到頁首＝多 60；兩個都有＝多 120），讓最後幾列可以捲到浮動鈕上方。原本只留 32，儲存櫃清單捲到最底時最後兩個檔案的「⋯」被蓋住、按不到（Playwright 用 `elementFromPoint` 檢查出來）。
- **程式整理**：沒用到的匯入與變數 23 個 → 2 個（剩播放核心 `engine.web.ts` 的兩個旗標，維持 12/8 的決定不動）。
- **共用程式檔 `__common`**：1.10MB（壓縮後 354KB），四天多了約 120KB，主要是 Line儲存櫃（畫面＋面板約 40KB）等新功能。逐檔看過，沒有像 12/8 那種「整套圖示庫被誤包」的大洞。可再省的（Line儲存櫃改成用到才下載約 40KB、`member-fields` 19KB、相簿管理 17KB，合計壓縮後約 22KB）效益小、而且儲存櫃是預設的快捷按鈕（改成用到才下載，每次進去會先閃一下讀取），這次不動。
- **程式檔部署時預先壓縮（第二批，2026-12-12）**：`apps/launch/scripts/embed-static.mjs` 打包靜態檔時，替程式檔、字型等文字類大檔（≥4KB、`index.html` 除外）多存一份最高等級 Brotli 壓好的內容（`br`）；`src/site.ts` 的 `serveStatic` 在瀏覽器收 Brotli 時直接送這一份（`content-encoding: br`＋`encodeBody: "manual"`，告訴執行環境不要再壓一次）。以前交給 Cloudflare 邊送邊壓只用低等級：共用程式檔 338KB、主程式 291KB；預先壓好是 258KB、230KB，**每次改版後使用者第一次開啟少下載約 22%**。注意：①判斷瀏覽器收不收 Brotli 要看 `request.cf.clientAcceptEncoding`（Cloudflare 會改寫 `accept-encoding`）；②分段讀取（Range）一律送原始內容；③`index.html` 每次請求都要套分享預覽，不可預先壓；④打包進伺服器的檔案因此變大（原始碼 8.4MB → 9.7MB），上傳上限是壓縮後 10MB，部署時看 `Total Upload … gzip` 的數字，接近上限就要改放到別處。測試 `tests/site.test.ts`。
- **讀取速度優化（杜杜龍 2026-12-13「優化讀取速度」）**：量測正式站 2 天的伺服器紀錄（台灣使用者，每支網址中位數）＋本機往返趟數工具 `tests/_rounds.prof.ts`，把「彼此不相依卻一個接一個查」的地方改成同時送出：
  ① 課程頁 `courseDetail`：分享永久編號（`readShareNos`，share-nos.ts 可傳入先讀好的結果）與本課附件（`extraRowsOf`）一開始就送出；會員狀態 `memberCourseState` 的「本人分享過的課」和批次查詢同時送出（影響課程列表、課程頁等）。會員開課程頁 6 趟 → 3 趟。
  ② 相簿總覽 `albumsIndex`：權限、獎銜、Line儲存櫃資料夾、網址路徑併進第一個 `Promise.all`，6 趟 → 2 趟。
  ③ 我的最愛 `GET /my-lists`：更新擁有者名字頭像、讀清單（含底圖表）、讀可建數量同時做，5 趟 → 2 趟。
  ④ `/me`：權限規則（`loadPermRules`，有 10 秒記憶）和其他查詢一起先讀，4 趟 → 3 趟。
  ⑤ Line儲存櫃原檔 `/locker/raw`：只讀一次雲端儲存（分段讀取直接讀那一段，檔案資訊跟著回來；超出範圍才再問一次大小回 416），每張圖少一趟。
  ⑥ 繳作業總數 `/homework/total`：放機房快取 5 分鐘（原本每次都問繳作業系統）。
  ⑦ 網頁版訪客第一次開站要做共用登入檢查時，程式一載入就先向會員中心要 nonce（`central.ts` 的 `earlyNonce`），不等畫面框架與本機儲存讀完。
  新增查詢時照舊：先加進現有的 `Promise.all`，用 `_rounds.prof.ts` 確認趟數沒有變多。

## 深度健康檢查（2026-12-14，杜杜龍要求：速度＋外部連結＋YouTube）
- **檢查結果**：四個專案型別檢查、自動測試全過（行動大學後端 436）。正式站近 3 天**沒有任何伺服器 5xx 回應**；錯誤紀錄主要是 iPhone Safari 的「Script error.」（跨網域腳本，看不到內容，不影響使用）、部署後舊網頁找不到新檔（會自動重新載入）、影片截圖排程抓太久。另有 12/12 教材排序（`/admin/courses/…/lessons/order`）3 次資料庫錯誤，但紀錄只有呼叫堆疊、看不到原因。
- **錯誤紀錄要寫出原因**：`api.ts` 的 `api error` 紀錄改成第一行就寫「方法、網址、錯誤名稱與訊息」，下次資料庫錯誤看得到是哪個限制失敗。
- **速度（台灣使用者，中位數）**：`/courses` 0.38 秒、課程頁 `/courses/:id` 0.62 秒、`/search-index` 0.67 秒、通知頁「繳作業」0.48 秒。這次：
  - **跨 App 呼叫走內部通道**：`wrangler.jsonc` 加 `services` 綁定 `HOMEWORK`（Worker `homework`），`homework-notices.ts` 有綁定就用 `env.HOMEWORK.fetch`，不繞公開網路；本機測試沒有綁定時照舊走公開網址。以後行動大學要呼叫同帳號的其他 Worker 也照這樣做。
  - **課程頁不再為了「能不能看報名名單」去查審核人員規則**：`reviewScope(ctx, s, { noRules: true })`。原本有審核人員規則的人每開一次課程頁，就會讀近一年上千筆報名並向中央查會員資料；`canSeeRoster` 只看審核群組與指定課程，用不到規則。`reviewScope` 本身也改成規則與批次查詢同時送出（少一趟）。會員開課程頁 4 趟 → 3 趟。
  - **留言清單**：課程檢查與留言查詢同時送出，3 趟 → 2 趟。
- **外部連結與 YouTube 全面檢查（唯讀）**：從正式資料庫取出所有 YouTube 教材（1083 堂、不重複 1033 支）、附件連結 77 個、上台者延伸連結 13 個、中心地址連結 3 個、Mux 影片。YouTube 用 oEmbed（`https://www.youtube.com/oembed?url=…`；401/403＝私人或禁止嵌入，404＝已刪除），其他連結用 GET 跟隨轉址。腳本做法：Node 要加 `NODE_USE_ENV_PROXY=1` 才會走雲端環境的代理伺服器，同時 6 個、每個 20 秒逾時。
  - 結果：壞掉 2 支 YouTube——`AWWrbDXgdI8`（「2026年」課程的新科鑽石／新科創辦人鑽石／新科翡翠／新科白金級以上／完整版 5 堂共用，影片已刪除）、`Wrenc44d220`（「王老師小線對焦」2022年10月17日，私人影片或禁止嵌入）。其餘外部連結都正常。Mux 直接開會回 403 是正常的（播放要簽名）。
  - 壞掉的影片要由杜杜龍換新連結，程式不自動改。

## 預覽版與功能開關（杜杜龍 2026-12-13 同意第 1、2 層：固定網址、資料共用正式站）
- **為什麼**：杜杜龍頻繁調整功能設計、常常反悔；以前每改一次就直接上線，正在用的人容易被打斷。現在「試做」先放預覽版，滿意才正式上線；已上線的新功能可以用開關先關著，反悔不用重新部署。
- **預覽版（第 1 層）**：
  - 固定網址 **https://learn.hglobal1985.com/preview**（打開＝這支手機進入預覽模式並回首頁；`/preview/off`＝回到正式版）。進入後畫面最上方一條橘色「預覽版：說明」橫條＋「離開」（`features/preview-banner.tsx`）。**修改紀錄（杜杜龍 2026-12-13）**：橫條寫「預覽版：N 項修改」，點一下展開每一條修改的標題＝預覽分支比 main 多的提交標題（`preview-deploy.mjs` 用 `git log origin/main..HEAD --no-merges` 算出、存成變數 `PREVIEW_CHANGES`，`/version` 的 `preview.changes`）。所以**累積在預覽版的每一項修改都要各自一個提交、標題寫成杜杜龍看得懂的中文**。之後換了新的預覽版，這支手機會自動跟上（不用再開一次網址）。
  - 原理（`apps/launch/src/preview.ts`）：同一個 Worker 的部署裡多放一個「預覽版本」、流量 0%（一般人永遠用不到、排程也不會跑到它）；帶 cookie `hg_preview=<版本編號>` 的請求，由 Cloudflare 區域 hglobal1985.com 的請求標頭規則（`http_request_late_transform`，ref `learn_preview_version`）加上 `Cloudflare-Workers-Version-Overrides`，改由預覽版本處理。**網址一樣，所以登入、會員中心、資料庫、圖片全部和正式站共用，不用動中央**（中央只允許 learn.hglobal1985.com 這個網域，另開網域會登不進去）。
  - 指令：在自己的分支提交後 `CLOUDFLARE_API_TOKEN=dummy npm run preview -w @learn/launch -- --note "這次要給杜杜龍看什麼"`（`scripts/preview-deploy.mjs`）：打包 → 套用 migration → 上傳新版本（不上線）→ 部署成「正式版 100%＋預覽版 0%」→ 把預覽版記進 KV `learn:preview`。不檢查是不是 main（預覽本來就是還沒合併的東西），但要先提交。
  - **同一時間只有一個預覽版**，後上傳的蓋掉前一個。**正式部署不再讓預覽版消失（杜杜龍 2026-12-15：「還沒上線以前，預覽版經常消失」）**：`safe-deploy.mjs` 先讀 KV 的預覽版紀錄，預覽版的提交還不在這次要上線的 main 裡＝還沒上線 → 改成「上傳新正式版＋部署成新正式版 100%＋原預覽版 0%」，再 `wrangler triggers deploy` 套用排程，預覽版原封不動留著（它的程式是放上去當時的版本，不含之後正式版的修正）；預覽版的內容已經併進 main（杜杜龍說「上線」後合併）才清掉預覽版與紀錄（預覽模式的手機自動回到正式版）。**「已經併進」的判斷（杜杜龍 2026-12-16 回報「上線了為什麼還是 21 項修改的預覽版」）**：預覽版常用「壓成一個提交」合併進 main，這時預覽版的提交不是 main 的祖先；所以祖先檢查不過時，再把「預覽版比分岔點多的修改」反向套用到 main 試試看（在程式庫最上層 `git apply --reverse --check`），套得上＝內容已經在 main，照樣清掉預覽版。保留失敗（預覽版本已不存在）就只部署正式版並清紀錄。正式部署一律帶 `PREVIEW:0`（`keep_vars` 會沿用上一版的變數，預覽版的 `PREVIEW:1` 不可以帶進正式版）。
  - **資料共用正式站**：在預覽版改的資料就是真的改了。所以預覽版裡的 migration 會直接套用到正式資料庫，**migration 一定只能「新增」（加表、加欄位），舊版正式站也要能照常運作**；不可以改名、刪除欄位。預覽版丟掉時，新增的表／欄位留著無害。
  - **分流改成「規則寫死版本編號」（杜杜龍 2026-12-13 回報「按進入預覽版沒反應」）**：原因是 cookie 存的是正式版從 KV 讀到的預覽版編號，KV 在各地機房最多舊 60 秒，剛換預覽版時把已經不在部署裡的舊編號寫進 cookie，Cloudflare 忽略這個編號，看到的還是正式版。現在 cookie `hg_preview` 只是記號（值 1；舊的編號也算），請求標頭規則 `learn_preview_version` 的條件是「有這個 cookie」、加上的標頭直接寫死目前預覽版編號；每次 `npm run preview` 最後由 `scripts/build-steps.mjs` 的 `setPreviewRule` 用 Cloudflare API 更新規則（幾秒內全球生效）。正式版不再做「cookie 和目前編號不同就重新導向」。進入後導到 `/?preview=時間`（避開瀏覽器快取）。
  - 打包步驟（套件齊全檢查、至尊／超派模式同步檢查、網頁打包、嵌入）兩個指令共用 `scripts/build-steps.mjs`。
  - **「正式版複本」已撤掉（2026-12-15 重大事故）**：2026-12-13 加的 `prod-copy.mjs`（預覽版上傳後把正式版再上傳一次）用的 Cloudflare 下載 API **不認版本編號、永遠回最新上傳的版本**，所以「複本」其實是預覽版程式＋正式版變數——**每次放預覽版，正式站就整個變成預覽版**（沒有橘色橫條，一般會員直接看到還沒核准的功能）。已刪除這支腳本；預覽部署改回直接「正式版 100%＋預覽版 0%」，並在部署前後比對正式站首頁的程式檔名，不一樣就大聲報錯。**代價：預覽版存在期間不可在 Cloudflare 後台改金鑰或變數**（Cloudflare 會拿最後上傳的預覽版上線）；要改先做一次正式部署。之後若要再做「放回最新」，必須用「從 main 重新打包再上傳」的方式，不可用下載 API。
  - 誰拿到網址都能進預覽模式（看到的只是還沒上線的畫面，權限與資料規則和正式版完全一樣）。
- **功能開關（第 2 層）**：
  - **設定頁最上面的預覽版入口（杜杜龍 2026-12-13：只有杜杜龍看得到）**：`features/preview-entry.tsx` 的 `PreviewEntry`，放在設定頁（`app/(tabs)/me.tsx`）管理功能清單的最上面。只給超級管理員（權限同 `admin/feature-flags`，鎖住不能分配）、只在網頁版、至尊模式不顯示。看正式版時是「進入預覽版」（目前沒有預覽版就灰色不能按、小字「目前沒有預覽版」）；看預覽版時是「回到正式版」並寫出 N 項修改。
  - 設定 › 人員與權限 › **預覽版與功能開關**（`app/admin/feature-flags.tsx`，只有超級管理員，權限總表 `locked`）：上半部顯示目前的預覽版與固定網址、「進入預覽版／回到正式版」；下半部每個試用中的功能一列，三段切換「關閉／只有我（超級管理員）／全部人」，改了立刻生效、不用部署。
  - 新功能要先關著上線時：在 `contract/ui-config.ts` 的 `FEATURE_FLAGS` 登記 `{ key, label, desc }`（key 英文小寫＋底線、上線後不可改），畫面用 `useFeature("key")`（`features/flags/use-feature.ts`，還沒讀到一律 false＝舊畫面），後端用 `featureOn(ctx, "key")`（`core/feature-flags.ts`）。預設關閉。
  - 確定全面開放、不會再反悔後：把判斷拿掉、從 `FEATURE_FLAGS` 刪除（資料表 `feature_flags`（migration 0239）的那一列留著無害）。
  - 網址：`GET /feature-flags`（任何人，回自己開著的功能）、`GET /admin/feature-flags`、`PUT /admin/feature-flags/:key {mode}`（只有超級管理員，稽核 `feature.flag`）、`GET /admin/preview-info`。
- **什麼時候用哪一個**（見 CLAUDE.md「預覽版優先」）：畫面與功能設計的修改 → 先上預覽版給杜杜龍看；杜杜龍說可以 → 合併、正式部署。改動大、想上線後先自己用幾天 → 正式上線但用功能開關先「只有我」。
- 預覽版修改紀錄太長（杜杜龍 2026-12-13「電腦版太長無法捲動」）：展開的清單最高＝視窗高度六成，超過就在清單裡捲動（`preview-banner.tsx`）。

## 開工簡報與部署檢查：查不到舊版本不等於「沒合併」（杜杜龍 2026-12-22）
- **誤報原因**：雲端環境只下載 main 最近幾十筆提交（淺層複製）。繳作業系統、點餐系統久沒部署，線上版本比這些更舊，git 查無此提交，開工簡報就誤報「有人從沒合併的分支部署過」，部署檢查也會誤擋正常部署。
- **現在**：查不到時先補抓 main 的完整紀錄（約 3 秒，只試一次）再判斷；分成三種結果：在 main 裡／確定不在（真的要先查清楚）／抓不到完整紀錄、無法確認（部署仍會停下，照訊息執行 `git fetch --unshallow origin main`）。開工簡報是 `.claude/hooks/session-start.sh` 的 `in_main`，部署檢查是 `packages/server-shared/deploy/guard.mjs` 的 `inHistory`，兩邊邏輯要一致。
- 開工簡報「main 最近合併的工作」改列 main 最近 8 項（壓成一個提交的合併也列得到；以前只認舊式合併，當天的合併全部漏列）。
- 測試：`apps/launch/tests/deploy-history.test.ts`（用真的 git 做淺層複製，三種結果都測）。

## 不可用「捷徑」的套件資料夾部署（杜杜龍 2026-12-15）
- 2026-12-15 從另開的工作區（git worktree）部署時，`node_modules` 用捷徑指回原本的資料夾：網頁打包照樣成功，但頁面清單是空的，正式站整站空白（「No routes found」）約 25 分鐘，重新從真正的套件資料夾部署後恢復。
- 現在 `apps/launch/scripts/build-steps.mjs` 打包前會檢查根目錄與 `apps/mobile` 的 `node_modules`，是捷徑就停下不部署（正式與預覽版共用）。另開工作區要部署時，直接 `npm install` 或用 `cp -al` 複製套件資料夾。
- 部署完一定要用手機寬度的瀏覽器打開首頁確認畫面有出來（不能只看版本網址）。

## 一個區塊出錯不拖垮整頁（杜杜龍 2026-12-16）
- 起因：2026-12-16 Line儲存櫃區塊讀到沒有等級的資料而出錯，因為「我」頁預設打開儲存櫃，整頁變成「這個畫面暫時出了點問題」，重新載入也一樣，杜杜龍約五分鐘無法使用（不是部署造成，是程式錯誤；同日已修正）。
- 現在「我」頁的每個功能區塊包在 `SectionGuard`（`apps/mobile/src/lib/lazy-part.tsx`）裡：出錯只有那一塊顯示「這一塊暫時無法顯示」＋重新整理，上方宮格照樣能換別的功能；錯誤照樣自動回報；網站剛更新、舊程式檔不存在照樣自動重新載入。新增會被預設打開的功能區塊，或其他整頁很多區塊的畫面，也用 `SectionGuard` 包起來。
- 部署本身對使用者的影響：新版上線瞬間，還開著舊網頁的人切到沒載過的頁面會找不到舊程式檔，已有自動重新載入（`error-report.ts` 的 `reloadIfStaleChunk`，2 分鐘內最多一次）；放預覽版不會動到正式站（部署腳本前後比對首頁程式檔）。

- **預覽版上線後一定要「清掉預覽版」（杜杜龍 2026-12-17 回報「已經讓你把預覽版上線，為何仍顯示預覽版 13 項修改」）**：原因＝合併進 main 時標題不同（一個 PR 合併好幾個提交），預覽分支上的舊提交仍被算成「還沒上線的修改」，而且杜杜龍的瀏覽器還停在預覽模式。**每次把預覽版的內容正式部署後，緊接著做**：①把 `claude/preview-combo` 重設成和 `origin/main` 一樣（`git checkout -B claude/preview-combo origin/main`、`git push --force-with-lease`）；②`npm run preview -- --note "已全部上線"`。橫條（`preview-banner.tsx`）看到備註是「已全部上線」且沒有修改項目，就自動離開預覽模式回到正式版（`/preview/off`），杜杜龍不用自己按「離開」。備註這五個字不可改。

## iPhone 加到主畫面的圖示（杜杜龍 2026-12-19 回報 iPhone 變成綠底「寰」字）
- 網頁每一頁都帶 `apple-touch-icon`（`embed-static.mjs` 補上），圖檔在 `apps/mobile/public/apple-touch-icon.png`。
- 另外放一份 `apple-touch-icon-precomposed.png`（內容相同）：iPhone 抓不到標籤指定的圖時，會改抓這兩個固定網址；兩個都抓不到才自己用標題第一個字（「寰」）做圖示。
- 綠底「寰」字＝加入當下 iPhone 沒抓到圖（多半是網路不穩），刪掉重新加入即可；換圖示時兩個檔案要一起換。

## 縮小 App 再回來，停在原本的地方（杜杜龍 2026-12-20 安卓桌面 App 實測）
- **原因**：手機記憶體不夠時，系統會回收背景的網頁；回來時瀏覽器只能重新開同一個網址（不是我們的程式在重新整理）。所以要靠「縮小前先存、重新開啟時放回」。
- **唯一模組**：`apps/mobile/src/lib/resume-snapshot.web.ts`（在 `app/_layout.tsx` 最前面載入；App 原生版是空的）。畫面被蓋住（`visibilitychange` hidden、`pagehide`）時存進 `sessionStorage` 的 `hg-resume`：
  1. 最近用過的資料（`client.ts` 的 `dumpApiCache`，最多約 2.5MB）→ 開啟時 `hydrateApiCache` 放回快取（時間記成很久以前），畫面直接顯示上次的內容、不出現讀取動畫，背景照常抓最新的。
  2. 每個捲動區塊的位置（用畫面結構位置記）→ 內容畫出來後捲回原位，最多等 6 秒；使用者一摸畫面就停。
  3. 播放器（影片、YouTube、聲音檔、第幾秒、是不是小視窗）→ `engine.restore()` 放回，**停在原本的秒數、不自動播放**（`engine.restoring()` 時 `attach` 不自動播、YouTube 嵌入網址 `autoplay=0`），按播放就接著看。
- 只在「同一個網址、12 小時內」且是被回收後重新開啟（`document.wasDiscarded`）或重新整理時才放回。**下拉重新整理會先清掉 `hg-resume`**（`packages/ui/src/lib/web-pull-refresh.ts`），拿到的一定是全新的。不碰任何登入憑證的鍵。
- 新增會讀資料的畫面不用另外處理（走 `useApi` 就自動有）。

## 雲頻道 YouTube 縮小改播聲音檔：聲音檔晚到也要接上（杜杜龍 2026-12-20）
- 雲頻道 YouTube 做過逐字稿的，伺服器取得的聲音檔永久保存在 `yt_audio_files`（`locker-transcribe.ts` 的 `bindYtAudio`，不刪），檔案頁回傳 `bgAudio`，縮小時播放器改播它（和課程教材同一套 `ytToBackground`）。不是 YouTube 的影片照舊用自己的通知欄背景播放。
- 修正：`locker-item-page.tsx` 的播放軌要跟著 `data.bgAudio` 更新；正在播同一支時拿到聲音檔，交給 `engine.request` 補上（`engine.web.ts` 同一支不重新載入，只補 `bgAudio` 並 `prepareBgAudio`）。以前頁面先用舊資料畫出、或逐字稿剛做好時，播放器拿不到聲音檔，縮小就沒聲音。

## 縮小再回來：長期記憶（杜杜龍 2026-12-20 錄影回報後指示「不管縮小過多久都要回到同一頁、同位置、同狀態」）
- 安卓的主畫面 App 常常不是被「回收」，而是整個重新開啟（出現大圖示、從首頁開始），分頁暫存（sessionStorage）會不見。
- 所以縮小時另外存一份**沒有期限**的長期記憶：`localStorage` 的 `hg-resume-app`（網址、捲動位置、播放器，很小）＋ IndexedDB `hg-resume-cache`（資料快取）。
- 只有「裝到主畫面的 App、從首頁全新開啟」才用它（長期記憶也只有主畫面 App 才存）：網頁最開頭的小程式（`embed-static.mjs` 的 `hg-resume-go`，一定要早於路由讀網址）直接換到縮小時那一頁（首頁留在上一頁），放回位置與播放器（停在原秒數、不自動播放）。瀏覽器分頁與分享連結照網址開。
- 程式唯一一份：`apps/mobile/src/lib/resume-snapshot.web.ts`。不可把登入憑證放進這份記憶，也不可用 `.clear()` 清它。

### 縮小後第一次回來整片白、點了沒反應（杜杜龍 2026-12-20）
- `lib/resume-snapshot.web.ts` 的 `watchResume`：回到畫面先碰一下整頁透明度逼瀏覽器重畫；2 秒內畫面沒更新再碰一次，再 1.5 秒仍卡住就先存好「現在的樣子」後自動重新載入（回到同一頁同一位置；同一分鐘最多一次）。
- 回來後超過 1.5 秒才有畫面（`resume_slow`）或卡住（`resume_stall`）都送前台錯誤回報（`/client-errors`），每週檢查時看有沒有出現、出現在哪一頁。
- YouTube 背景聲音：YouTube 自己開始播（自動播放、點影片本身）也設定「想播放」並準備背景聲音檔；聲音檔晚到時正在播也馬上準備；每支聲音檔各準備一次（`engine.web.ts` 的 `unlockBgAudio`）。原本只有按我們的播放鈕才準備，所以第一次縮小聲音就停。

### 登入、登出瞬間閃「這個畫面暫時出了點問題」（杜杜龍 2026-12-21）
- 原因：聊天首頁（`features/chat/chat-home.tsx`）在「沒登入就提早 return」的後面又呼叫了一個 hook（`useRef`）。聊天頁在背景保持掛載，登入／登出時 hook 數量改變，React 丟錯誤 #310／#300，整頁顯示錯誤畫面後自動重新載入。
- 【永久】hook（`useState`、`useRef`、`useEffect`、`useMemo`、`useCallback`、`useFocusEffect`、自訂的 `use…`）一律寫在元件最上面、任何提早 return 與條件之前。
- 程式風格檢查已開 `react-hooks/rules-of-hooks`（錯誤等級，`eslint.config.mjs`；原本只放了一個空殼、沒有真的檢查）。合併前跑 `npx eslint apps packages`，有錯誤不可合併。這次一併修掉另外三處：`course-edit/field-groups.tsx`（主辦單位欄）、`locker/transcript-card.tsx`（逐字稿卡）、`player/player-layer.web.tsx`。

## 全站統計總覽（杜杜龍 2026-12-22「一個後台頁面，互動式圖形化，一目了然全網站常見資訊」）
- **入口**：設定 › 統計與容量 › 「全站統計總覽」（`/admin/overview`，排在統計分析、使用統計前面，三頁上方有同組分頁）。權限＝能看統計分析的人（`canViewStats`，功能權限總表 `admin/overview`）。
- **後端**：`GET /admin/overview?days=1|7|30|90`（`apps/launch/src/core/overview.ts` 的 `siteOverview`，型別在 `contract/overview.ts`）。所有查詢一次 `Promise.all`；日期一律台灣時間（`date(欄位,'+8 hours')`）。
- **畫面**（`apps/mobile/app/admin/overview.tsx`）：期間切換（今天／7／30／90 天）→ 每日趨勢（膠囊切換：登入會員、使用人數、開站次數、觀看、新按讚、新訂閱、新留言、報名開通、完成教材；一次只畫一項、點長條看那天數字，沒點時顯示合計／平均／最高）→ 三組數字卡（課程與內容、會員與使用、觀看與互動；綠色「＋N」＝期間新增；點有趨勢的卡會切換上面的趨勢並捲回頂端）→ 開站時段（24 小時）→ 排行（各專區／系列課程時數、觀看最多教材、按讚最多教材、點閱最多課程／系列／中心、訂閱最多、最常使用的會員、裝置、系統、至尊／超派模式；有課程的點了打開課程）。圖表一律單一品牌綠、不做兩條刻度的混合圖。
- **今日登入／使用人數**：新資料表 `daily_active`（migration 0321：day 台灣日期、who、member）。App 開站回報（`POST /usage` kind=visit）時記一筆：會員記會員編號，訪客記「網路＋裝置特徵＋瀏覽器」雜湊（不存 IP）；**杜杜龍本人的操作不記**（和使用統計同一套判斷）。上線時用短影音、看課程、完成教材、按讚、留言的紀錄補了過去的會員活動（總部帳號不補）；訪客從 2026-12-22 起才開始有。
- 數字定義：會員人數＝曾登入本 App（`member_contacts`），「＋N」＝第一次出現在 daily_active 的日期落在期間內；觀看次數＝教材累計（`page_views` kind=lesson，含訪客），期間新增＝會員短影音停留滿 3 秒＋課程頁看教材；按讚＝會員讚＋訪客讚；訂閱＝中心／系列／課程＋個人頻道＋品牌；課程總時數＝已上架課程教材的「時長（分鐘）」加總（沒填時長的教材算 0）。

## 畫面當掉、按重新載入還是當（杜杜龍 2026-12-22 回報預覽版「聲音檔」頁）
- **原因**：重新整理時會先放回上次存的資料（`apps/mobile/src/lib/resume-snapshot.web.ts`）；換了新版程式後，舊資料少了新畫面要用的欄位，整頁當掉；按「重新載入」又放回同一份，永遠打不開。「AI 中心」頁同一天也發生過。
- **做法**：存資料時記下主程式檔名（每一版不同），**換了版本就不放回舊資料**（捲動位置、影片照舊放回）；錯誤畫面的「重新載入」先 `forgetResume()`，一定拿全新的資料。登入憑證完全不碰。
- 既有的後端回應加了新欄位時，前端讀新欄位一律當作可能沒有（`?.`、`?? []`）。

## 在 Cloudflare 後台新增或修改祕密，會把「最後上傳的版本」變成正式版（2026-12-23 查出，重要）
- 事故：2026-12-23 02:39～03:03（台灣時間）整站每 2 秒重新整理一次，共 24 分鐘，也把會員中心問到被擋（一分鐘 1,021 次 429）。原因：在後台新增祕密時，Cloudflare 拿「最後上傳的版本」複製成新的正式版，那時最後上傳的是預覽版。
- 已加兩道保護：①`previewMeta`（`apps/launch/src/preview.ts`）只給真的帶預覽 cookie 的人預覽資訊；②`leaveOnce`（`preview-banner.tsx`）同一個分頁 10 分鐘內只自動離開預覽一次。
- **還擋不住的**：有「還沒上線的預覽版」時在後台新增祕密，預覽內容會直接變成正式版。所以：要新增祕密，先確認沒有等待上線的預覽版，或請 AI 一起做，做完看 `/api/v2/version` 的編號，不對就重新部署正式版。

## 更新後舊畫面照常能用（杜杜龍 2026-12-23）
- **原因**：每次更新，舊版的程式檔就從網站上消失；手機裡還開著的舊畫面，點到還沒下載過的頁面就讀不到，畫面壞掉或突然重新載入。
- **做法**：正式、預覽部署打包完都呼叫 `apps/launch/scripts/keep-static.mjs`，把這一版的程式檔留一份在雲端儲存空間 `static-old/`（只傳沒傳過的，通常幾秒）；線上找不到的程式檔由 `src/old-static.ts` 從那裡拿。每一版的清單在 `static-old/_builds/`。
- **保留多久**：最近 14 天的版本＋至少最新 10 版；更舊而且沒有版本在用的自動刪除。一版約 2.3 MB，重複的檔只存一份。**不可手動清 `static-old/`**。
- 傳檔失敗只警告、不擋部署（頂多和以前一樣自動重新載入最新版，`error-report.ts` 的 `recoverFromStaleChunks` 仍保留）。
- 檔名裡的「...」會被 Cloudflare 上傳介面擋下，存的時候換成 `_dots_`（兩邊同一條規則，測試 `tests/old-static.test.ts`）。

## 額度與花費（杜杜龍 2026-12-24：「後台設定頁面，讓我可以查詢各種額度用量，包括雲端瀏覽器、雲端伺服器主機…等」）
- 頁面：設定 › 統計與容量 › 額度與空間 › 額度與花費（`app/admin/cloud-usage.tsx`，只有超級管理員；可在功能權限另外開放）。後端 `core/cloud-usage.ts`、網址 `GET /admin/cloud-usage`（`?fresh=1`＝重新讀取，平常 1 分鐘內用同一份）。
- 內容：最上面是這個**帳單月**（Cloudflare 每月 12 日起）多花的錢與每天多花的長條圖；下面 14 項預設收起——雲端伺服器主機、雲端瀏覽器、網站主程式、聊天室即時連線、背景工作排隊、Cloudflare AI 點數、Claude 額度、檔案儲存空間、資料庫、快速設定區、即時縮圖、寄 Email、影片播放流量（Mux）、YouTube 取得聲音。點開看細項、每天用量、主要用在哪裡、超過怎麼算錢。
- **名稱一律白話**，帳單上的英文名稱只放在展開後最下面的小字（對帳用）。新增任何會計費或有額度的雲端服務，都要在 `cloud-usage.ts` 加一項、在頁面的 `ICONS` 加圖示。
- 用量直接問 Cloudflare 的統計服務（和統計分析同一組唯讀權杖 `CF_API_TOKEN`），是整個帳號一起算；花費照官方價目 `PRICE` 自己算（**估計值**，官方帳單金額要另一種權限才讀得到）。價目變動只改 `PRICE`。讀不到的那一組寫原因，合計會註明少算了幾項，不可以當成 0。
- 不自動更新（統計服務晚幾分鐘，自動更新沒有意義），要看最新的按「重新讀取」。
- 主動提醒（`owner-watch.ts`）只留 `cloud-host`；原本的 `cloud-cost`（開始收費就通知）在杜杜龍 2026-12-24 啟用用量保全後已移除，不要加回來。`cloud-host`＝雲端伺服器主機連續 6 小時沒關機；2026-12-20～24 發生過，見 PR 1803。
- 直條圖共用 `features/stats/columns.tsx`（全站統計總覽也用它），不要另寫。測試 `apps/launch/tests/cloud-usage.test.ts`。

## 用量保全（杜杜龍 2026-12-24；會員中心串接指令 2026-12-24.1 三、33，檢查清單 93）
- **保全是會員中心做的**：同一個 Cloudflare 帳號裡的 Worker `hglobal-guard`，每 5 分鐘檢查整個帳號的用量，快要多花錢時就請行動大學暫停背景工作。行動大學只負責「問」，**不要另外再做一套**。杜杜龍在會員中心後台的用量頁按「恢復」。
- **怎麼問**：`wrangler.jsonc` 的 `services` 綁定 `GUARD`（entrypoint `Gate`），`core/guard.ts` 的 `guardPaused(env)`＝`env.GUARD.paused("learn")`，回 `{ at, reason }` 或 null。結果最多記 30 秒，模組最外層只放已經拿到的結果，不可以放還沒完成的 Promise。5 秒沒回答、出錯、沒接上＝當作沒有暫停、照常做，並寫進日誌（`usage guard`）。
- **誰要問（只有背景工作）**：
  - 佇列 `learn-jobs`：入口在 `src/queue-jobs.ts` 的 `HEAVY_JOBS`，每一種都要寫 `back`（恢復後由排程的哪一件補叫）。
  - 每 10 分鐘的排程：`worker.ts` 的 `heavy(名稱, 做什麼)`。
  - 批次的迴圈：每做一小批用 `pausedNow()` 再問一次。它只在背景工作裡才會問；會員或後台自己按的、正在畫面上等的，不問也不會停。
- **不可以停、也不可以問的**：每分鐘的通知排程（推播、開課提醒）、聊天與群發、收 LINE（含視頻號下載，走 `learn-push`）、帳號合併補抓、會員資格更新、每週備份；會員登入、看課程、讀內容、報名、會員正在用的 AI。**不可以放進 `core/ai-gate.ts` 的 `runAi`**。
- **工作不可以遺失、不可以重複付費**：`learn-jobs` 一收到就簽收、`max_retries` 是 0，所以**不可以用 `retry()`**（訊息會直接消失）。要做的事一定先記在資料庫，佇列只是叫醒。只送一次的工作（YouTube 取得聲音 `yt-audio`）先寫進 `yt_audio_progress`（migration 0340：`job`＝wait 排隊、run 已開始；`kicks` 補叫次數，最多 12 次），由排程 `tickFetchJobs` 補叫；開始做之前先用 wait → run 搶下來，叫到兩次也只有一個會做。每週固定星期幾同步的清單，剛好整天暫停就在 8 天後補做。
- **畫面**：會員與後台的逐字稿顯示「已暫停，等待恢復」（`GUARD_WAIT_TEXT`），不可以標成失敗。這些畫面只讀資料庫記下來的那一筆（`pauseState`，`ui_settings` 的 `guard_pause`；超過 35 分鐘沒有再確認就不算數），不問保全。後台橫幅「已自動暫停」＋原因＋「去會員中心按恢復」（`features/admin/guard-banner.tsx`，只有超級管理員）在設定頁最上面與每一個設定功能頁上方；整個 API 只有 `GET /admin/guard` 會去問保全。
- **原本的上限都留著**：AI 每日 9,000 點（`ai-gate.ts`）等照舊。保全只看得到 Cloudflare；其他廠商要各自有上限。Claude 不設每日上限（杜杜龍 2026-12-24 決定：100 美元免費額度用完就自動停，不要再問）；YouTube 取得聲音、繁星捕手、Mux 列在 `docs/pending-decisions.md` 等杜杜龍決定。
- **避免重複通知**：杜杜龍 2026-12-24 17:11 已在會員中心用量頁啟用保全，主動提醒的 `cloud-cost` 因此移除；`cloud-host`（轉檔主機沒關機）與「額度與花費」頁保留。
- **設定頁入口（杜杜龍 2026-12-24 在設定頁搜尋「保全」找不到，要求加上）**：設定 › 系統與統計 ›「用量保全」（功能總表 `menu.ts`，只有超級管理員），點了直接開會員中心用量頁，行動大學自己不另做一頁。
- **測試**：`apps/launch/tests/guard.test.ts`（暫停時不執行、恢復後接著做、沒有遺失也沒有重複、查不到照常、會員功能不受影響、新增佇列工作或排程沒有登記就不過）。正式部署與預覽版部署都先跑它和 `ai-gate.test.ts`，**沒過就不部署**。

## 頁面自動更新至少隔 15 秒（杜杜龍 2026-12-24）
- 一律用 `apps/mobile/src/lib/poll.ts` 的 `usePoll(做什麼, 要不要, 隔多久)`：最少 15 秒；切到別的 App、別的分頁或被別頁蓋住就完全停止，回來時隔夠久會馬上更新一次。已改：聊天首頁、秘書信箱、系統對話、群發進度、雲頻道逐字稿、LINE 存檔等待頁、視頻號下載、綁定 LINE 精靈、圖片重新壓縮。
- 例外只有聊天室裡正在對話的即時訊息（`app/chat/[id].tsx`）；底部數字本來就是每 30 秒。

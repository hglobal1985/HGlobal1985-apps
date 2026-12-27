# 杜杜龍規則：共用元件（packages/ui，行動大學與繳作業系統共用）

> **新網站上線以後**：行動大學改用 `packages/kit`；`packages/ui` 現在由繳作業系統使用（新網站只拿 `lib/open-system-browser.ts` 一支）。`packages/server-shared` 行動大學、會員中心、繳作業、點餐都還在用。
> 下面提到的 `apps/mobile`、`apps/launch` 在提交 `2917ea8f`；改這兩個資料夾以後，合併前跑 `npm run check:all`。

- **共用元件資料夾（杜杜龍 2026-11-26 決定）**：寰宇行動大學（`apps/mobile`）與寰宇繳作業系統（`apps/homework-app`）的畫面元件**只有一份**，放在 `packages/ui/src/`（資料夾結構與原本的 `src/` 一樣：`ui/`、`theme/`、`lib/`、`features/`）。改這裡的檔案＝兩個 App 一起變；**不可以複製一份到某個 App 裡另外改**。
- **找檔案的規則**：兩個 App 的 `@/` 路徑（`tsconfig.json` 的 `paths`）都是「先找 App 自己的 `src/`，找不到再找 `packages/ui/src/`」。所以程式照樣寫 `import { Button } from "@/ui/button"`，不用改。其他規則檔（`docs/rules/*.md`）提到的 `src/ui/…`、`src/theme/…`、`src/lib/…` 檔案，如果在 App 的 `src/` 找不到，就在 `packages/ui/src/` 同一個位置。
- **已搬進共用資料夾（第一批，2026-11-26，74 個檔案）**：設計規範 2.0（`theme/tokens.ts` 正本、`theme.ts`、`layout.ts`、`ui-scale.ts`）；介面元件（`Screen`、`TopBar`、`Button`、`Card`、`AppText`、`Field`、`Check`、`Chips`、`Select`、`Dropdown`、`DateSelect`、`Stepper`、`Slider`、`SegmentTabs`、`Section`、`FormBlock`、`NoticeBox`、`Pill`、`Fold`、`CollapseToggle`、`ListRow`、`IconButton`、`EmptyState`、`LoadingView`／`ErrorView`、`BottomSheet`／`SheetScroll`、`SheetAction`、`SheetRow`、`SettingsFooter`、`ShareIcon`、`DimBackdrop`、`GradientFrame`、`showFlash`／`flashText`、`LoadingSapling`、`LoadingLadybug`、`InAppBrowserBanner`、`InstallCard`、`ElderControls`、`Ticker`…）；`features/confirm.tsx`（`confirmSheet`）；全站行為（`lib/elder-mode.ts` 至尊／超派模式的切換與字體、`global-scale`、`no-page-zoom`、`stable-scrollbar`、`web-pull-refresh`、`bottom-gap`、`unsaved-guard`、`page-back`、`sheet-back`、`back-close`、`settings-page`、`in-app-browser`、`install-app`、`keep-scroll`、`fullscreen`、`search-memory`、`color-utils`、`error-report`、`inline-page`）。
- **每個 App 自己提供的「轉接檔」（共用元件會 import，兩個 App 在自己的 `src/` 各放一份，對外名稱要一樣）**：`@/lib/app-mode`（至尊／超派兩種模式各要顯示哪些功能：`useModeProfile()` 至少要有 `stackHeaders`、`sheets`）、`@/state/session`（`useSession()` 至少要有 `member`、`refreshMember`、`invalidate`）、`@/api/client`（至少要有 `UPGRADING_MSG`）、`@/features/player/shrink`（`reportPlayerScroll`）、`@/features/player/use-player`（`usePlayer()` 回傳 `{ track, playing }`）。**共用元件不可以 import 其他 App 專屬的檔案**；真的需要時，新增一個轉接檔並寫進這一條。
- **還留在行動大學、不共用的**：課程卡、課程封面、緞帶、品牌、縮圖標記、小樹苗、食譜、廣播、寰宇大學圖示、底部主選單 `BottomBar`（含行動大學的分頁與重設行為）、`lib/share.ts`（用行動大學的分享預設值）、`lib/web-push.ts`、`lib/app-mode.tsx`（行動大學的模式設定檔）。
- **改共用元件時一定要兩個 App 都檢查**：`npm run check:all`（新網站、繳作業、點餐一次跑完），過了才能合併。至尊／超派同步檢查（`check-mode-parity.mjs`）與圖示精簡（`embed-static.mjs`）都已經把 `packages/ui/src` 算進去。
- **第二批（2026-11-27）已搬進共用資料夾**：
  - **底部主選單 `BottomBar`**（`ui/bottom-bar.tsx`，外觀、黃色膠囊、至尊／超派模式鍵與「偷看」動畫）：每個 App 只在自己的 `src/lib/nav-tabs.tsx` 提供 `NAV_TABS`（分頁清單，型別在 `ui/nav-types.ts`）、`useNavBadges`（紅點數字）、`useNavHidden`（依身分藏起來的分頁）、`useNavSkin`（特殊配色；原本給行動大學的書櫃用，書櫃 2026-12-15 移除後兩個 App 都回傳 null）、`useNavTrack`（記住分頁位置）、`onModeKey`（按模式鍵）、`MODE_PAGE`（模式頁網址或 null）。模式設定檔（`lib/app-mode.tsx`）要有 `tabs`、`bigNav`、`modeKey`。皇冠圖示 `features/elder/crown-icon.tsx` 也在共用資料夾。
  - **看圖程式 `EdmLightbox`**（`features/courses/lightbox.tsx`，從 `edm-viewer.tsx` 拆出來；兩指放大、拖曳、左右滑換張、檢視全部 `lightbox-grid.tsx`、下載、分享、上傳者、第幾張）。行動大學專屬的「相簿資料夾」「圖片資訊」由 `apps/mobile/src/features/courses/edm-viewer.tsx` 用 `registerLightboxParts` 接上（沒接的 App 就沒有那兩顆鈕）；行動大學原本 import `edm-viewer` 的寫法不用改（它會轉匯出）。
  - **相簿整套**：`features/courses/album*.tsx`、`lightbox-library.tsx`、`edm-info.tsx`、`features/uploads/album-upload(.web).tsx`、`album-replace(.web).ts`。它們目前仍呼叫行動大學的相簿 API，另一個 App 要用之前，要先在自己的伺服器提供同樣的相簿 API 與下面列的轉接檔。
  - **上傳與壓縮**：`features/uploads/video-compress(.web).ts`（瀏覽器內影片壓縮）、`upload-progress.tsx`（進度條）、`file-rules.ts`、`exif-meta.ts`、`hms.ts`、`features/admin/image-tools.ts`（照片壓縮 `cropCompress`）、`lib/album-memory.ts`；播放時間軸 `features/player/seek-bar.tsx`；上傳設定欄位 `features/uploads/upload-settings-fields.tsx`。
- **元件目錄 `@/ui` 分兩層**：共用元件的目錄在 `packages/ui/src/ui/index.ts`；行動大學的 `apps/mobile/src/ui/index.ts` 先匯出全部共用元件，再加上行動大學專屬的。共用元件裡寫 `import { … } from "@/ui"` 時，只能用共用目錄裡有的名稱（繳作業系統的型別檢查會擋）。
- **轉接檔完整清單（2026-11-27；共用元件 import、每個 App 在自己的 `src/` 提供）**：`@/lib/app-mode`、`@/lib/nav-tabs`、`@/state/session`（`useSession` 要有 `member`、`refreshMember`、`invalidate`；`useApi` 只有相簿用）、`@/api/client`（`api(method, path, body)`、`resolveUrl`、`UPGRADING_MSG`、`CoverMediaItem` 型別；相簿另用 `CourseSummary` 等）、`@/lib/share`（`shareImage`、`downloadImage`、`shareImages`、`downloadImages`）、`@/lib/thumb`（`useThumb`）、`@/lib/usage`（`trackUsage`）、`@/lib/feature-track`（`trackFeature`）、`@/lib/app-assets`（`APP_LOGO`、`APP_NAME`）、`@/features/player/shrink`、`@/features/player/use-player`；只有相簿套件才用的：`@/features/courses/edm-viewer`、`@/features/courses/use-search-settings`、`@/features/format`、`@/features/recipes/recipe-zone`、`@/lib/roles`、`@/state/ui-config`。
- **兩個 App 共用的上傳壓縮設定（杜杜龍 2026-11-26）**：正本在 Cloudflare KV「hg-shared-settings」（id `0287ee74946943298b5a7b7885930829`，兩個 Worker 都綁成 `SHARED`），程式在 `packages/server-shared/src/upload-settings.ts`（一般圖片／中心首頁圖／EDM 的長邊與畫質、影片高度／位元率／每秒格數、存檔格式）。行動大學：設定頁照舊（「儲存空間管理」），`saveConfig` 存檔時同步寫進 KV、`loadConfig` 讀取時以 KV 為準（第一次 KV 是空的就用行動大學目前的值當起點）。繳作業系統：「我的 › 上傳設定」（超級管理員，`GET/PUT /api/upload-settings`），作業照片與短影片壓縮都用這份。KV 跨地區同步約 1 分鐘。各 App 自己的大小與長度上限（行動大學短片 60 秒、作業短影片 3 分鐘 80MB）不在共用設定裡。
- **第三批（2026-11-27）**：
  - **手機推播**：加密與傳送（RFC 8291、VAPID）抽到 `packages/server-shared/src/web-push.ts`（`sendPush(私鑰, 寄件網址, 裝置, 內容)`、`vapidPublicKey`、`encryptPayload`），行動大學 `apps/launch/src/push.ts` 只包一層接上自己的金鑰與網址（行為不變）；手機端的推播開關 `lib/web-push.ts`（`pushState`、`enablePush`、`disablePush`）在共用資料夾，兩個 App 的伺服器都要提供 `GET /push/key`、`POST /push/subscribe`、`POST /push/unsubscribe`。背景接收程式 `public/sw.js` 每個 App 各放一份，內容完全相同、只差最上面 `APP` 那一段（`apps/homework-app/tests/push-sw.test.ts` 會檢查；改一份要改兩份）。登記自動修復 `healPush`、登出解除 `detachPush`（`lib/web-push.ts`）、畫面接收與收掉通知 `lib/push-messages.ts` 也在共用資料夾；規則見 notices.md「手機通知」（杜杜龍 2026-12-23）。每個 Worker 各自的金鑰：Cloudflare Secret `VAPID_PRIVATE_JWK`。
  - **播放控制列外觀 `ControlsBar`**（`features/player/controls-bar.tsx`：播放／暫停〔讀取中＝小瓢蟲〕、時間軸 `seek-bar.tsx`、倒數剩餘時間、倒退 10 秒／快轉 10 秒〔`onSkip`，杜杜龍 2026-12-10：放在時間軸右邊，手機、平板、電腦、全螢幕都有〕、倍數、字幕 CC、全螢幕〔浮動小視窗按鈕已於 2026-12-18 移除，不可加回〕；時間與倍數文字在 `features/player/time-format.ts`）。行動大學課程頁的 `PlayerControls` 只把自己的播放引擎接到它身上；**要改播放控制列外觀只改 controls-bar.tsx，兩個 App 一起變**。
  - **影片檢視 `VideoViewer`**（網頁 `ui/video-viewer.web.tsx`、App `ui/video-viewer.tsx`〔expo-video〕：全黑全螢幕在畫面內播放、下方是 `ControlsBar`、✕ 與上一頁／返回鍵關閉）。
  - **「加入主畫面」卡片 `InstallCard`**：App 名稱改讀轉接檔 `@/lib/app-assets` 的 `APP_NAME`（行動大學＝寰宇行動大學、繳作業系統＝寰宇繳作業系統）。
- **第四批（2026-11-27）**：
  - **手機共用登入 `lib/sso-keychain.ts`**：iPhone 共用 Keychain 群組（`Apple 開發團隊代碼.com.hglobal1985.shared`、鍵名 `hglobal.sso`）的讀寫 `readNativeSso`／`writeNativeSso`、`nativeSsoEnabled`、`memberOfToken`。團隊代碼寫在每個 App 的 `app.json → extra.appleTeamId`（`4W7QRTXN5Y`，不是秘密），`ios.entitlements.keychain-access-groups` 要有 `$(AppIdentifierPrefix)com.hglobal1985.shared`。行動大學手機版（`apps/mobile/src/api/central.ts` 的 `nativeSsoStart`／`nativeSsoCheck`，`state/session.tsx` 開啟與回到前景時呼叫）與繳作業系統都用它：在其中一個 App 登入，另一個開啟就自動登入；「登出所有 App」連同另一個一起登出。Android 是選做，目前略過。網頁版的共用登入照舊（整頁導向會員中心詢問）。
  - **推播設定卡 `PushCard`／`PushSwitchRow`**（`features/push-switch.tsx`，從行動大學搬來）：開關＋「傳一則測試通知給我」＋收不到時的排查步驟 `pushTroubleshoot()`（照 iPhone／安卓／電腦分開寫，真的有送到才顯示）。行動大學的 `POST /push/test` 回每一支裝置真正的結果 `results`；繳作業系統回 `{ devices, ok }`（送到幾支裝置），0 支就提示重新開啟。
  - **伺服器的中央驗證 `packages/server-shared/src/central-verify.ts`**：Access Token 驗證 `createTokenVerifier(中央網址, app_id, 取得 fetch)`（RS256、JWKS 快取 10 分鐘、不認得 kid 重抓）與 webhook 簽章 `verifyWebhook`。兩個後端的 `central.ts` 只接上自己的 app_id。
  - **伺服器的服務金鑰與聯絡查詢 `packages/server-shared/src/central-service.ts`**（`createServiceClient` → `token`、`forget`、`lookupContactEmails`；`validEmail`）。行動大學 `central.ts` 的 `serviceToken`、`lookupContactEmails` 改用它。
  - **ZIP 壓縮檔串流 `packages/server-shared/src/zip-stream.ts`**（`zipStream`、`zipNamer`、`crc32Update`）：邊讀邊打包、不壓縮、UTF-8 檔名、每包請控制在 4GB 內（呼叫端分包）。繳作業系統的「一鍵下載備份」在用；行動大學之後要做「整包下載」也用這份。
  - **錯誤回報 `lib/error-report.ts`**：轉接檔 `@/lib/app-assets` 要多提供 `APP_ORIGIN`、`ERROR_REPORT_PATH`（行動大學 `/api/v2/client-errors`、繳作業系統 `/api/client-errors`）。
- **第五批（2026-11-27）**：
  - **中央登入共用工具 `lib/central-client.ts`**：`CentralError`、`createCentralRequest`（呼叫中央、錯誤轉中文）、`createTokenVault`（手機安全儲存／網頁 localStorage、跨分頁換發鎖 `withLock`、`onExternalChange`、`migrateFromSession`）、`isOutdated`、`nonceHash`、`randomHex`。行動大學 `api/central.ts` 與繳作業系統 `central/auth.ts` 都改用它（鍵名沿用各自原本的，不會讓人被登出）；各 App 的登入流程（回傳網址、畫面）仍在自己的檔。
  - **站內通知→推播的共用流程 `packages/server-shared/src/notice-push.ts`**（`flushNoticePushes`）：先標記再推、失效裝置刪除、失敗累計、清理。繳作業系統用這一份；行動大學 2026-12-23 起改用自己的 `src/push.ts`（會重試、合併、記錄送達），兩邊共用 `eachLimit`（一支裝置沒回應不會卡住後面的人）。
  - **新 App 範本**：見 `docs/old-rules/new-app.md`。
- **還沒共用的**：行動大學的播放引擎本身（YouTube／Mux／音檔、迷你播放器、續播；`features/player/engine*`）、行動大學「儲存空間管理」頁本身（它還有其他行動大學專屬設定；上傳壓縮那幾欄改的是同一份）。

- **預設封面與封面失聯保護（杜杜龍 2026-12-09）**：`ThumbFallback`、`SafeImage` 搬進 `packages/ui/src/ui/`；圖檔由轉接檔 `@/lib/app-assets` 多提供 `APP_FALLBACK_COVER`（各 App 的 `assets/cover-fallback.jpg`，App 圖示縮成 320px）、`APP_FALLBACK_BG`（圖示四邊的底色）。新 App 也要提供這兩個。

- **回到頁首鈕與右下角浮動鈕登記（杜杜龍 2026-12-10）**：`ui/scroll-top.tsx`（`ScrollTopButton`、`useScrollTop`）、`lib/fab-registry.ts`（`useRegisterFab`、`visibleFab`）在 `packages/ui`，`Screen` 內建，所以行動大學與繳作業系統所有用 `Screen` 的頁面都有「回到頁首」。規則見 ui-modules.md「全站『回到頁首』浮動鈕」。
- **「點名稱冒確認小膠囊」`AskChip`／`useAskChip`（杜杜龍 2026-12-10）**：`ui/ask-chip.tsx` 在 `packages/ui`，「認識他」與留言附上影片的「前往」共用；規則見 ui-modules.md「『點名稱 → 旁邊冒確認小膠囊 → 按了才前往』共用模組」。

## 右下角快捷鈕 2 秒沒用就變半透明（杜杜龍 2026-12-10）
- 「留言／回到頁首／往下」這組浮動快捷鈕（`packages/ui/src/ui/scroll-top.tsx`）：2 秒沒有滑動頁面、也沒有按它，整組淡到只剩 15% 看得見（杜杜龍 2026-12-10 由 35% 改 15%），不擋內容；一滑動頁面或手指碰到就立刻恢復。
- 滑動通知用模組內的 `wakeFloats()`（`useScrollTop` 的 onScroll 呼叫），不經過 React 重畫，滑動不會變慢。右下角＋按鈕不受影響。

## 上拉面板貼在鍵盤正上方（杜杜龍 2026-12-11 回報：點職稱打字，取消／儲存下面多出一大段空白）
- 原因：Android Chrome 預設鍵盤只縮小「可視範圍」（visualViewport），整頁版面高度不變，面板貼在整頁最下面就和鍵盤錯開（下面多一段空白或按鈕被蓋住）。
- 做法：`packages/ui/src/ui/bottom-sheet.tsx` 的 `useVisibleArea()`：網頁上可視範圍下方被蓋住超過 80 點（或可視範圍被捲動）時，面板的背景層改成剛好等於可視範圍（top＝offsetTop、height＝可視高度），面板一定貼在鍵盤正上方；鍵盤沒開或瀏覽器自己縮整頁時照原本排版。所有上拉面板（含 `EditSheet`）都經過這裡，行動大學與繳作業系統一起生效，不要在個別面板另做鍵盤處理。

- **所有輸入框不要自動填入（杜杜龍 2026-12-15，安卓、iOS、網頁都要）**：手機鍵盤上方不要跳出鑰匙（密碼）、卡片（信用卡）、定位（地址）的自動填入列。共用模組 `packages/ui/src/lib/no-autofill.ts`：①每個 `<TextInput>` 一律寫 `{...NO_AUTOFILL}`（安卓 `autoComplete="off"`＋`importantForAutofill="no"`、iOS `textContentType="none"`、網頁 `autocomplete="off"`），行動大學與繳作業系統全部 72 個輸入框都已加上，**新增輸入框一定要加**；②網頁版另由 `installNoAutofill()`（兩個 App 的 `_layout.tsx` 呼叫）把畫面上所有 input／textarea 補上 `autocomplete="off"`（保險）。個別欄位真的需要自動填入時加 `data-autofill="keep"`。最後顯示與否由瀏覽器／手機系統決定，不保證 100% 消失；會員也可在 Chrome 設定關掉自動填入。

## 對會員中心的請求共用工具（杜杜龍 2026-12-23，串接指令 2026-12-23.1）
- `packages/server-shared/src/central-ask.ts`（`createCentralFetch`、`isUnknown`、`retryAfterMs`）：什麼算答案、什麼時候重問、429 暫停。伺服器與三款 App 的前台都用它，不可以直接 `fetch` 會員中心。
- `packages/server-shared/src/request-scope.ts`（`runInRequest`、`background()`、`inBackground()`、`createTurns()`）：每個請求自己的背景工作、同一件事同時只問一次（不共用還沒完成的等待）。
- `central-service.ts`、`central-verify.ts`、`packages/ui/src/lib/central-client.ts` 都已改用。規則見 member-central.md「會員中心沒有回答＝暫時不知道」。

## 共用規矩（`apps/homework-app/tests/shared-rules.test.ts` 自動檢查，違反就不能合併）
- 確認視窗的標題有「刪除、清除、永久、還原」：一律用 `confirmDanger()`，打字輸入 ok 才能按確定（杜杜龍 2026-12-04 永久）。
- 圖示一律寫 `import Ionicons from "@expo/vector-icons/Ionicons"`：從根引入會多下載約 470 KB。
- 不可以清空整個瀏覽器儲存（`localStorage.clear()` 這一類）：會把登入一起清掉，會員就被登出。
- 返回＝回到真正的上一頁：同一頁裡的切換用 `replace` 或 `setParams`，不可以推一頁自己上去（杜杜龍 2026-12-17 永久）。
- 橫的還是直的一律用 `useIsLandscape()`，不可以比寬和高：iPhone 打開鍵盤時畫面會變矮，比了會把整個畫面拆掉重來。

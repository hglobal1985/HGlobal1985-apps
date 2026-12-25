# 寰宇行動大學（learn）開發守則

杜杜龍是程式小白：回覆一律使用台灣繁體中文、白話說明。接手前先讀 `docs/v2-handoff.md`。

## 執行過程的顯示一律用中文（杜杜龍 2026-12-09 永久指示，違反視為嚴重錯誤）
- **最常犯的錯：最後的完成報告寫成英文**（2026-12-09 清單頁改版回報整段英文，杜杜龍再次指正）。**回覆、完成報告、通知處理說明也一律中文**；送出前先檢查有沒有英文句子。每次杜杜龍送出訊息，`.claude/hooks/rules-search.py` 都會先印出【語言提醒】。
- 杜杜龍看不懂英文。**工作過程中顯示給杜杜龍看的每一句話**（每一步做什麼的說明、進度、指令說明 description、待辦清單、PR 標題與內容、提交訊息）都要用台灣繁體中文，不可以用英文句子；程式碼、檔名、指令本身照原樣，但旁邊的說明要用中文白話寫。

## 不必每個主題開新對話（杜杜龍 2026-12-04 永久移除舊規定）
- 已**永久移除**「一個對話只做一個主題，做完換新對話」的規定：同一個對話可以接著做新主題，不要再要求或建議杜杜龍開新對話。做完仍要回報「已完成什麼、還沒做什麼」，規則與進度照常寫進文件與交接 Issue。

## 杜杜龍只說「繼續」時（2026-11-27）
- 先讀 `hglobal1985/id` 交接 Issue #2 最後幾則留言，找出「待辦」裡第一個還沒做的項目，直接開始做（目前順序：生態系統功能 3 錯誤回報週報 → 4 每週備份 → 5 截圖測試）；一次只做一項，做完回報並把結果寫回 Issue #2；杜杜龍再說「繼續」就接著做下一項（同一個對話即可）。全部做完就回報「都完成了」。

## 等杜杜龍決定的事（2026-12-22 指示：不可因為對話被壓縮而遺忘）
- 清單正本在 **`docs/pending-decisions.md`**（編號固定）。對話被壓縮後、換新對話、或杜杜龍回「編號＋答案」時，先讀這份檔案；有決定或做完就馬上更新狀態。杜杜龍沒回答的不可自己開始做。

## 稱呼（杜杜龍永久指示，2026-11-26，違反視為嚴重錯誤）
- **擁有者統一稱為「杜杜龍」**：App／網站畫面上的文字、錯誤訊息、AI 回覆、程式註解、文件與規則段落，凡是指這位擁有者，一律寫「杜杜龍」，**不要寫「業主」**（例如「杜杜龍指定」「杜杜龍 2026-11-26 指示」）。
- 2026-11-26 已把全站程式、註解與文件裡的舊稱呼一次改成「杜杜龍」（只有 `apps/launch/migrations/` 裡已經套用過的歷史檔案沒動，那裡的「業主」也是指杜杜龍）。
- 回報給杜杜龍時，需要提到他本人就稱「杜杜龍」。

## 登入永久維持（杜杜龍 2026-12-12 永久指示，違反視為嚴重錯誤）
- **每一次程式更新都不可以影響已登入會員的登入狀態**：會員一旦登入，不論任何情況（部署更新、會員中心忙碌或斷線、網路不穩、伺服器錯誤）都永久維持已登入，除非他自己按登出。不可改登入憑證的存放鍵名、不可清空瀏覽器儲存、不可讓新版要求重新登入；只有會員中心明確拒絕憑證才算登出。做法與檢查點見 docs/rules/member-central.md「程式更新絕不影響登入」。

## 「上一頁」一律要攔（杜杜龍永久指示，2026-11-26，違反視為嚴重錯誤）
- **全站過去的舊功能與未來的新功能，只要有「填到一半、有修改沒存、離開會遺失」的需求，不只是畫面上的返回／取消鈕，連「瀏覽器的上一頁」與「安卓／手機的返回手勢、返回鍵」也一律要攔下**，跳出「儲存／放棄／繼續編輯」讓杜杜龍決定；不可以靜默離開、遺失內容。
- 做法（不要另寫）：①上拉面板（`BottomSheet`／`EditSheet`）已內建（`lib/sheet-back.ts`，上一頁＝呼叫面板的關閉、有未存內容的 `EditSheet` 會詢問）；②整頁的設定頁／表單頁：`SettingsFooter`＋`useUnsavedPrompt`（`lib/settings-page.ts`），一頁一個儲存鈕；③全螢幕視窗用 `useBackToClose`（`lib/back-close.ts`）。新增任何表單、面板、頁面時，一定要套用其中一種，並用瀏覽器上一頁與手機返回手勢實測。

## 用語（杜杜龍永久指示）
- **一律用「報名課程」，不要用「購買課程」或「購買」**。對應用語：報名清單（不是購物車）、報名紀錄／報名編號（不是訂單）、繳費（不是付款）、報名審核（不是訂單審核）、免費報名（不是領取）。
- 原本設定頁的「訂單紀錄」例外已取消（杜杜龍 2026-12-07）：現在在「我」頁的宮格，一律叫「**報名紀錄**」。
- 免費課程：報名當下自動通過，不需審核。付費課程：報名後由窗口在站內審核繳費後才開通。

## 多個 AI 同時開發的協作守則（杜杜龍永久指示，2026-11-20，違反視為嚴重錯誤）
目的：杜杜龍會隨時換新的 AI 對話，也可能同時有好幾個 AI 各做不同功能；**後部署的人不能蓋掉先部署的成果**。
1. **只有 `main` 是正本**。每個 AI 一律開自己的分支（`claude/…`）改程式 → 推上去 → 開 PR → **合併進 `main`**；不要在分支上直接部署。
2. **部署只用 `npm run deploy -w @learn/launch`（`apps/launch/scripts/safe-deploy.mjs`）**，不可手動拼 `wrangler deploy`。這個腳本會擋下：有未提交的修改、不是最新的 `main`、線上版本（`GET /api/v2/version` 的 git 編號）不在目前程式歷史裡（＝會蓋掉別人的成果）。被擋下時照訊息做：先 `git pull origin main` 取得最新程式，再重新驗證、部署。**不可用 `--force` 繞過**，除非杜杜龍明說。
3. **開工前先同步**：`git fetch origin && git checkout main && git pull`，再從最新的 `main` 開新分支；開工前也看一下 `git branch -r --no-merged origin/main`，有別人還沒合併的分支就先判斷會不會碰到同一批檔案，會的話先問杜杜龍。
4. **合併前先把 `main` 併進自己的分支**（衝突自己解，不可丟棄別人的程式）；改到共用檔案（`api-core.ts`、`routes/*.ts`、`contract.ts`、`CLAUDE.md`、`courses-view.tsx`…）時，只增加自己的段落，不要整檔重寫或重新排版。
5. **資料庫 migration 編號要避開別人的**：新增 migration 前看 `apps/launch/migrations` 最新編號，合併時若撞號就改成下一個（部署腳本會依序套用）。
6. **做完要在 CLAUDE.md 加上自己這項功能的規則段落**（接手的 AI 靠它知道現況），並在回報中說明部署的版本（`/api/v2/version`）。
7. **開工第一步先開「草稿 PR」**（杜杜龍 2026-11-27）：從最新 main 開分支後，先推一個提交、開草稿 PR，標題寫要做什麼。GitHub 的 PR 清單＝所有對話、所有 Claude 帳號共用的工作看板；新對話開工前先看還開著的 PR，**有人正在改同一批檔案就不要同時改**（先問杜杜龍，或等它合併）。一個 PR 只做一件事，做完當天合併，不要留著半成品分支。
8. **開工簡報**：每個新對話一開始，`.claude/hooks/session-start.sh` 會自動列出各 App 線上版本、main 最近合併的工作、最近 3 天別的對話還沒合併的分支與它們改的檔案（【開工簡報】）。看到線上版本「不在 main 的歷史裡」要先查清楚，不可直接部署。（寫「抓不到完整的提交紀錄，無法確認」不是警告，照它說的補抓紀錄即可。）
9. **部署（杜杜龍 2026-11-27 起）**：維持由 AI 自己部署（杜杜龍不採用 GitHub 自動部署：每次等 3～5 分鐘太久）。每款 App 都用同一套安全檢查（`packages/server-shared/deploy/guard.mjs`）：行動大學 `npm run deploy -w @learn/launch`、繳作業系統 `npm run deploy -w @homework/api`；新 App 也要照做（版本網址回報 `sha`）。**合併前一定要自己跑 `npm run check:all`（全部檢查一次跑完），過了才合併、部署**：GitHub 不再每次上傳都檢查，只有每天晚上總檢查一次（杜杜龍 2026-12-25 同意減少重複檢查；只改文件的不用跑）。**杜杜龍的做法：同一時間只用一個 AI 開發、合併、部署**；萬一同時有兩個，部署安全檢查也會擋下會蓋掉別人成果的部署。
10. **Cloudflare 帳號固定由部署環境提供（杜杜龍 2026-11-27 選方案 B：公開程式庫不放帳號編號）**：`wrangler.jsonc` 不寫 `account_id`；部署安全檢查（`guard.mjs`）要求環境變數 `CLOUDFLARE_ACCOUNT_ID`，沒有就停下不部署（雲端環境已設定；換新環境或新 Claude 帳號時，請杜杜龍在環境設定加上這個變數，值是寰宇 Cloudflare 帳號編號）。Worker 執行時要用的帳號編號（統計分析 `cf-stats.ts` 的 `CF_ACCOUNT_ID`）只存在 Cloudflare 後台的 Worker 變數（`keep_vars: true` 會保留它，程式庫裡不寫）。憑證沒有這個帳號的權限就直接失敗，不可改帳號來「讓它過」。其他生態系（例如 starry.phd）的 App 用自己的帳號編號。公開程式庫也不放杜杜龍的信箱。
11. **分支清理**：合併後分支要刪（GitHub 設定「自動刪除已合併分支」）；另有每週一自動清理（`.github/workflows/cleanup-branches.yml`，只刪內容已在 main、3 天沒動、沒開 PR 的分支）。

## 杜杜龍已決定
- **App 最高原則：盡量減少打擾（杜杜龍 2026-12-16 永久指示）**：盡量減少對使用者不必要的重複確認、頻繁確認與打擾。設計新功能時預設「按了就生效」，不要再多加「確定嗎？」或第二次詢問；只有「刪了就救不回來」的高度危險動作才用 `confirmDanger()`。要加任何新的確認步驟前，先問杜杜龍。（例：LINE 選「誰看得到」按了直接改、不再確認，杜杜龍 2026-12-16 選「維持現狀」。）
- **同一件事只通知一次，不重複打擾（杜杜龍 2026-12-20 永久指示）**：同一則訊息、同一件事不要對使用者重複發送或一再提醒（例如 LINE 已回覆「正在存」，存好後就不再另外推播或發通知；改成在第一次的回覆裡給一個會自動更新的連結）。新增任何通知、提醒、推播、LINE 回覆前，先確認不會跟已經發過的內容重複；真的需要第二次通知，先問杜杜龍。
- **成品頁面工具（Artifact）要先問（杜杜龍 2026-11-27 永久指示，違反視為嚴重錯誤）**：這個工具很耗杜杜龍的 AI 額度。**沒有經過杜杜龍同意，不可以使用 Artifact（發布成品頁面、網頁、文件頁）**。遇到適合用它的時機（例如整理成可分享的報告、總表、互動頁面），要**主動告訴杜杜龍「這裡適合做成頁面」並先詢問要不要用**；杜杜龍沒同意就直接在對話裡用文字和表格回覆。
- **全自動合併與部署，不要詢問、不要等杜杜龍（杜杜龍 2026-11-20 永久指示）**：功能做完、測試與檢查通過後，AI 自己開 PR → 合併進 `main` → 用 `npm run deploy -w @learn/launch` 部署（流程與安全檢查不變，不可 `--force`），再回報部署的版本；**不必先問「要不要合併／部署」**。（在 Claude Code 雲端環境部署時設 `CLOUDFLARE_API_TOKEN=dummy`，真正的憑證由系統代換。）
- **Git 與分支的技術決定全權交給開發者**（杜杜龍 2026-11-13）：推哪個分支、何時同步 `main`（快轉）都由 AI 自行判斷執行，不必再問杜杜龍；回報時只用白話說「已同步」即可，避免 commit、快轉等術語。
- **開發一律第一優先：手機 UI 操作最佳化**（杜杜龍 2026-11-12 永久指示）。新畫面與修改都先以手機寬度（約 390px）設計與驗證：觸控目標夠大、單手好操作、不靠滑鼠右鍵／懸停／拖曳小控制點、表單不被鍵盤或底部分頁列遮住，再顧電腦版。驗證時至少用手機寬度的瀏覽器截圖檢查，回報時說明手機上的操作方式。
- **預覽版優先（杜杜龍 2026-12-13，取代 2026-11-13「封測階段不建測試環境」）**：畫面與功能設計的修改，做好先用 `npm run preview -w @learn/launch` 放上**預覽版**，把固定網址 https://learn.hglobal1985.com/preview 給杜杜龍看（資料共用正式站）；杜杜龍說可以／上線，才照下面「全自動合併與部署」合併進 main、正式部署。**錯誤修正也一樣先放預覽版（杜杜龍 2026-12-21 永久）**，只有杜杜龍明說「直接上線」的才直接部署。（例外：`docs/pending-decisions.md` 第 34 項重新開發，他 2026-12-25 說不用預覽、不用分段、不用試用，一次做好直接上線再告訴他。）已上線但想先關著的新功能用「功能開關」（設定 › 預覽版與功能開關）。細節見 docs/rules/performance-ops.md「預覽版與功能開關」。
- **逐字稿／字幕斷句不可以用固定字數切（杜杜龍 2026-12-17 永久，違反視為嚴重錯誤）**：要照停頓點與合理、完整的句子切，教材、儲存櫃、純音檔、字幕全部同一套（`contract/transcribe.ts` 的 `splitSentences`／`whisperCues`／`retimeCues`），不可另寫。見 docs/rules/media-transcribe.md「【永久規則】逐字稿／字幕斷句」。
- **寰宇創辦人王儷凱的儲存櫃特殊設定永久不可改（杜杜龍 2026-12-16，違反視為嚴重錯誤）**：他傳的任何檔案、連結（LINE 或 App）都不問、不確認「誰看得到」，一律「寰宇白金以上」；他的 LINE 綁定也不可改。做法見 docs/rules/line-locker.md「【永久・不可誤改】」。
- App 名稱「寰宇行動大學」維持；只有會員中心本身的畫面不顯示「寰宇」，其他 App 可以顯示。
- 暫時保留：訂單（報名紀錄）存下單時的顯示名稱、保留深色模式。
- 中央會員系統（`hglobal1985/id`）原則上不要碰；杜杜龍 2026-11-12 授權過一次例外（新增 `GET /v1/eligibility/context`）。之後若還需要改，先問杜杜龍，並遵守該 repo 的 `AGENTS.md`。
- 杜杜龍 2026-11-12 核准：報名紀錄可保存報名當下的「中心名稱」（分派審核與對帳用）；其餘 Amway 資料仍不得保存。
- 正式站已關閉測試身分登入（`DEMO_LOGIN: off`）；測試請用本機（`wrangler.local.jsonc`，不提交）。
- 不在對話、程式或 repo 放任何金鑰；機密由杜杜龍在 Cloudflare 後台設定。

## 統一設計規範（杜杜龍永久指示，2026-11-16）
- **所有設計一律以「行動大學程式實際使用的設計」為全生態系統一設計規範**（《寰宇生態系統一設計規範 2.0》，取代 1.0）。正本＝`apps/mobile/src/theme/tokens.ts`；文件＝`docs/hglobal-color-standard.md`、`docs/hglobal-tokens.json`；完整設計系統頁面＝「寰宇行動大學設計系統」https://claude.ai/artifact/RjQ7W2sAfARSkhgjKF5RRU 。
- 改任何色值、字級、間距、圓角時，三處（tokens.ts、兩份 docs、設計系統頁面）要一起更新；中央會員系統要跟進時，替杜杜龍寫好可貼給中央 AI 的指令（`docs/central-request-design-standard-2.md`）。
- 舊的 1.0 規範與另一個帳號的舊設計系統頁面都不再參照。

## 資料正本規則（杜杜龍永久指示，2026-11-14，違反視為嚴重錯誤）
- **「中心」清單只以中央會員系統為準**（`GET /v1/vocab/suggestions?pool=education_center`）。行動大學**不可自行新增**中心名稱，也**不可把本地資料（報名紀錄、審核群組、課程…）裡出現過的名稱混進中心清單**。
- 後端：`/centers` 只回中央清單（`centerList`，查不到用最近一次成功的，失敗不快取）；任何要存「中心」的欄位（主辦單位、審核群組負責中心與成員中心）一律用 `assertCentralCenters` 驗證必須在中央清單內。新增任何會用到中心／獎銜／職務等「中央定義」的欄位時，也要照這個做法，不可在行動大學另建一份。
- 其他由中央定義的資料（獎銜階梯、職務、會員資料）同理：以中央為準，行動大學不自行新增或修改。

## 雲端花費與用量（杜杜龍 2026-12-24 永久指示，違反視為嚴重錯誤）
- **不可以讓 Cloudflare 在杜杜龍不知情時多花錢**：會花錢的功能或批次工作，先告訴杜杜龍金額，他同意才做；排程與重試都要有次數上限。會花錢的背景工作一律先問「用量保全」（`core/guard.ts`），暫停時留在資料庫等恢復；會員登入、看課程、讀內容、報名不可以問保全。做法見 docs/rules/performance-ops.md「用量保全」。
- **新的資料庫查詢先看 `EXPLAIN QUERY PLAN` 和 `rows_read`**：確認有用到索引、讀的筆數合理才上線，不可以整張表掃過去。
- **頁面自動更新至少隔 15 秒，沒在看就停**：一律用 `lib/poll.ts` 的 `usePoll`，不可自己寫 `setInterval` 去問伺服器（只有聊天室裡正在對話的即時訊息例外）。

## 共用元件速查（每個畫面都要遵守；細節與完整規則見 docs/rules/）
- 分享：`ShareIcon`＋`shareLink`（系統分享選單）；分享文字範本在「設定 > 分享預設值」。
- 確認動作：`confirmSheet()`／`confirmAsk()`（底部確認面板，不用瀏覽器對話框）；**高度危險動作（重新產生金鑰、永久刪除、還原、刪帳號…）一律用 `confirmDanger()`／`typeOk: true`，要打字輸入「ok」才能按確定（杜杜龍 2026-11-28 永久規定，見 docs/rules/ui-modules.md）**；所有上拉面板用 `BottomSheet`；選單點選列用 `SheetRow`；清單用 `SheetScroll`。
- 上方工具列：`TopBar`／`PageHeader`；右側按鈕 `TopBarButton`（綠色）；可分享頁面要給 `backTo`。
- 一句話回饋：`flashText()`／`showFlash()`（不用 toast）；背景暗化 `DimBackdrop`；流光邊框 `GradientFrame`。
- 編輯面板：`EditSheet`（取消在左、儲存在右同一列）；按鈕取消 `variant="cancel"`（左、紅框）、儲存在右（深綠）；欄位群組 `FormBlock`、`BrandField`／`CategoryField`／`HostField`。
- **下拉選單（杜杜龍 2026-11-24 永久指示，不可另做）**：原地展開的下拉一律用 `Dropdown`（`ui/dropdown.tsx`，即會員資料獎銜／中心／系統的樣式：深綠 2px 框、選中淡綠底、再按一次收起）；`Select` 在至尊模式自動改用它（不顯示欄位標籤），超派模式仍是上拉面板。
- **至尊模式專用控制項（杜杜龍 2026-11-24 永久指示，不可另做）**：`ui/elder-controls.tsx` 的 `ELDER_FIELD`（粗 4px 綠框、大圓角、高度）、`ElderTabs`（標籤列，通知頁用）；至尊模式下拉＝`Dropdown big`（`Select` 自動帶）、搜尋框也用同一份 `ELDER_FIELD`。新增至尊模式頁面的標籤／下拉／輸入框一律用它們。
- **不能用的功能保持顯示、灰色不能按（杜杜龍 2026-12-11 永久）**：同一種面板不論內容類型，欄位位置一致；不適用的勾選／按鈕不可隱藏，改灰色並用小字說明（見 docs/rules/ui-modules.md）。
- 日期：`DateSelect`；切換鈕：`SegmentTabs`；勾選：`Check`；數量膠囊：`CountPill`／`CardCount`。
- **並排膠囊強制同一列（杜杜龍 2026-12-11）**：`PillRow`＋`OutlinePill`（放不下就縮、顯示…，不換行），見 docs/rules/ui-modules.md。
- **本卡特殊規則**：編輯／設定第一行一律 `SpecialRulesBanner`（亮橘色、只能看、有特殊才顯示），內容只寫在 `features/special-rules.ts`（杜杜龍 2026-12-09，見 docs/rules/ui-modules.md）。
- 讀取中：整頁 `LoadingView`（灌溉小樹苗）、小塊 `LoadingLadybug`；沒有圖的縮圖／封面：`ThumbFallback`（新版 App 圖示「書本幼苗」）；封面圖一律用 `SafeImage`（失聯自動換成 App 圖示）；舊版綠色學士帽 App 圖示已永久刪除（杜杜龍 2026-12-09）。
- **網站暫時無法使用（部署更新、伺服器錯誤、會員中心連不上）一律顯示「網站正在升級中，請3分鐘後再試」＋升級動畫（杜杜龍 2026-12-07 永久）**：整頁用 `ErrorView`（自動判斷）、小區塊 `UpgradingView compact`；文字唯一一份在 `packages/server-shared/src/upgrading.ts`，不可另寫。
- 封面：`ArtUploader`、`EdmManager`、`LessonArt`＋封面庫；圖片存 R2 前一律 `shrinkImage`；顯示縮圖用 `useThumb()`。
- 課程資訊卡 `CourseCard`、清單列 `CompactRow`、教材列 `MaterialRow(s)`、遮罩 `LockMask`、登入提示 `LoginPrompt`／`GuestGate`、加入清單 `HeaderAddToList`／`RowAddToList`、放大看圖 `EdmLightbox`。
- **影片／封面不鎖比例、比例不符自動放大填滿（杜杜龍 2026-12-05 永久）**：外框尺寸用 `StageFrame`／`useStageBoxStyle()`（手機 150、平板電腦 16:9），封面圖 `cover`；**影片播放一律維持原始比例（`STAGE_VIDEO_FIT`，Mux 與 YouTube 同一個值，不放大填滿）**；Logo、圖示、管理頁裁切預覽除外，細節見 docs/rules/layout-responsive.md。
- 排版：新頁面用 `Screen`＋`useLayout()`（不寫死欄數、不自己乘字體倍數）；手機 390px 優先，另驗 iPad 820×1180 與 1180×820。
- 管理者專用大面板一律走 `features/admin-parts.tsx`（用到才下載）；圖示名稱寫成字串；伺服器不相依的查詢放同一個 `Promise.all`。
- **設定頁的管理功能（杜杜龍 2026-12-08 整合）**：入口、分組、搜尋、常用、各功能頁上方的同組分頁，全部讀功能總表 `features/settings/menu.ts`；新增管理功能頁一律加進總表（不要把入口寫進設定頁、也不要在功能頁自己加同組分頁），細節見 docs/rules/ui-modules.md「設定頁整合」。
- **功能權限模組（杜杜龍 2026-12-10）**：設定功能頁的身分判斷一律 `canUsePage`／`canUseSuperPage`（`features/perm/access.ts`）；新增設定功能頁要同時登記權限總表 `PERM_PAGES`；篩選用的 `SegmentTabs`／`Chips` 給 `perm="代碼"`（表單選項不可以給），見 docs/rules/permissions.md。
- 新增任何以中心為鍵的資料表要加進 `center-reconcile.ts` 的 `KEY_COLS`；新增存封面圖的欄位要加進 `usedImageKeys`。

## 開發與流程
- 後端：`apps/launch`（Cloudflare Worker `learn` + D1 `learn-v2`），測試 `npm test -w @learn/launch`。
- **後端 API 已依功能拆檔（杜杜龍 2026-11-27）**：共用函式與型別在 `apps/launch/src/core/*.ts`（base 基礎、courses 課程、course-admin 課程管理與教材、orders 報名、series 系列與小編、media 封面相簿、course-fields 課程欄位與建立課程（原 library.ts，書櫃已移除）、keywords 關鍵字審核群組留言板；`api-core.ts` 只是全部轉出的總入口）；各功能的網址在 `apps/launch/src/routes/*.ts`（system、my、courses、orders、centers、media、recipes、sync、admin-courses、admin）；`api.ts` 只組合總路由表與處理請求。大檔已再拆小（2026-12-04：`media-albums`、`admin-lessons`、`admin-brands-series`、`admin-keywords-roster` 在原陣列裡原位展開；中央串接分成 `central-*.ts`，入口仍是 `central.ts`），見 `docs/rules/performance-ops.md`。新增網址加進對應的 routes 檔（同一檔內順序會影響比對）；共用函式放進對應的 core 檔並 export。不要再把功能程式寫回 api.ts 或 api-core.ts。
- **前後端共用的資料格式已拆檔（杜杜龍 2026-11-27）**：`apps/launch/src/contract/*.ts`（members-courses 會員與課程、orders-central 報名與中央審核、media-misc 相簿縮圖播放通知、achievements 學習成就、ui-config 畫面設定、admin 統計關鍵字）；`contract.ts` 只是全部轉出的總入口，舊的 import 不用改。新增型別或常數放進對應的檔並 export。
- App：`apps/mobile`（Expo），型別檢查 `npm run typecheck -w @learn/mobile`。
- **共用元件在 `packages/ui/src/`**（杜杜龍 2026-11-26：行動大學與寰宇繳作業系統共用同一套，改一次兩邊一起變；`@/` 先找 App 自己的 `src/` 再找這裡）。改共用元件時兩個 App 的型別檢查都要過。規則見 `docs/rules/shared-ui.md`。
- **寰宇繳作業系統**：`apps/homework-api`（Worker `homework`）、`apps/homework-app`（Expo）；規則見 `docs/rules/homework-app.md`；部署和行動大學一樣全自動（`npm run deploy -w @homework/api`，不必先問；杜杜龍 2026-11-27 同意）。上架 App 商店才要先問杜杜龍。
- 部署：見 `docs/v2-handoff.md`「部署指令」。杜杜龍在 Cloudflare 後台改變數後，記得確認程式沒有被退回舊版。
- **部署前套件齊全檢查（杜杜龍 2026-11-21 回報「＋邀請」按鈕當機）**：原因是雲端環境沒裝到新加進 `package.json` 的 `qrcode-generator`，網頁打包照樣成功，但用到它的頁面在使用者手機上才丟出「找不到模組」而當機。`apps/launch/scripts/safe-deploy.mjs` 現在在打包前檢查 `package.json` 列的每個套件都真的裝在 `node_modules`，缺了就自動 `npm install`，還缺就停下來不部署。**新增任何套件時一定要同時跑 `npm install`；本機型別檢查若出現 `Cannot find module` 就是沒裝好，不可忽略。**邀請面板的網址也改成最多 3 行、任意位置折行。
- **中央串接指令永遠讀最新版（杜杜龍 2026-11-22 永久指示）**：中央會員的串接指令最新版固定在 https://id.hglobal1985.com/handoff/learn（純文字、公開、沒有金鑰，雲端環境用 `curl` 就讀得到）。每次杜杜龍說「照串接指令做」或貼了舊版內容，**一律重新讀這個網址，不要憑記憶或舊的貼上內容做**；讀不到要告訴杜杜龍，不可猜。已經串接過的只補差異（先比對「六、已串接 App 的更新檢查清單」），做完把 `central.ts` 的 `INTEGRATED_VERSION` 改成新版本號。

## 詳細規則索引（依功能分檔；開工前先 `grep -rn 關鍵字 docs/rules/` 找相關規則，動到那個領域必讀）
- `docs/rules/ui-modules.md`：共用介面元件（面板、提醒、動畫、按鈕、返回列、**並排膠囊強制同一列 `PillRow`**…）
- `docs/rules/layout-responsive.md`：平板／電腦版面、縮放、捲軸、下拉重新整理、底部選單（8 條）
- `docs/rules/course-edit.md`：課程編輯、章節、教材、區塊、品牌、系列套用（41 條）
- `docs/rules/covers-media.md`：封面、EDM、相簿、縮圖、圖片與檔案儲存（54 條）
- `docs/rules/center-page.md`：中心頁、訂閱、公告、課表（36 條）
- `docs/rules/achievements.md`：徽章與學習成就（10 條）
- `docs/rules/misc.md`：其他（1 條）
- `docs/rules/cards-zones.md`：寰宇大學首頁、專區、系列、卡片與清單頁（27 條）
- `docs/rules/registration-access.md`：報名、誰能瀏覽、費用與權限（6 條）
- `docs/rules/member-central.md`：中央會員串接、登入、審核、職務、通知推播、**會員中心沒有回答＝「暫時不知道」（不可當成沒有權限、不可登出）**（39 條）
- `docs/rules/me-page.md`：**底部選單「我」頁**（個人資訊卡＋學習中＋我的最愛／報名紀錄＋上台／留言／成就合併成唯一窗口，宮格入口）
- `docs/rules/notices.md`：**通知頁、待辦、手機通知（怎麼響、自動修復）、站內橫幅、Email 只寄重要的、每月學習報告、主動提醒、訂閱通知雙方**（**新增通知種類一律預設不寄 Email**；**新增建議清單、額度、背景工作一律登記到主動提醒**；2026-12-06 全面重新規劃，取代所有舊的通知頁規則；新增通知一律 `notify()`＋`NOTICE_TYPES`）
- `docs/rules/comments.md`：**課程留言板與教材的讚**（**留言與讚以每一筆教材為單位**、時間點、置頂、@ 標記分享者與通知、回覆、編輯刪除權限、頭像獎銜中心、封面留言數）
- `docs/rules/my-lists-library.md`：我的最愛（我的書櫃已於 2026-12-15 永久移除）
- `docs/rules/youtube-sync-import.md`：YouTube 同步、匯入工作、一次性匯入、**重複影片照樣上架、由杜杜龍決定要不要合併**、**乾淨世界影片（和 YouTube 同一個欄位、自動判斷來源）**、影片來源測試頁
- `docs/rules/performance-ops.md`：載入速度、部署、伺服器效能與維運、**預覽版與功能開關**、**用量保全**（新增任何背景工作、佇列、排程必讀）
- `docs/rules/elder-mode.md`：至尊模式（長輩大字簡易版）／超派模式切換、字體放大、跟著手機字體（1 條）
- `docs/rules/shared-ui.md`：**共用元件資料夾 packages/ui**（行動大學與繳作業系統共用同一套元件、轉接檔、哪些已搬、共用上傳設定、推播）（11 條）
- `docs/rules/homework-app.md`：寰宇繳作業系統（apps/homework-api、apps/homework-app）（9 條；2026-12-10 加「花園」：送花感謝、3D 範本、移除方法）
- `docs/rules/hglobal-join.md`：**寰宇點餐系統 hglobal-join**（第一個「輕量網頁版 App」：Worker＋原生網頁、D1、多場活動、不登入也能點餐、中央登入、管理員用 App 內邀請網址新增）
- `docs/rules/new-app.md`：**新增一款寰宇 App 的範本與檢查清單**（照繳作業系統做；要用哪些共用模組、上線前檢查）
- `docs/rules/line-locker.md`：**Line儲存櫃**（官方 LINE 帳號收照片／影片／連結／檔案、綁定、瀏覽權限、共同協作者、只用免費的回覆訊息、金鑰放哪）
- `docs/rules/ai-center.md`：**AI 中心與 AI 模式、AI 每日用量上限**（**所有 Cloudflare AI 只能經過 `core/ai-gate.ts` 的 `runAi`，要花錢一定先看金額並同意**、Claude／Cloudflare 一鍵切換、Claude 一律 Sonnet 最新版、額度用光自動切回並每天試一次、呼叫 Claude 一律 `callClaude`）
- `docs/rules/media-transcribe.md`：**教材逐字稿批次**（後台「逐字稿批次」頁：全站聲音檔／影片／YouTube 整批轉文字、背景佇列、免費額度與付費上限、Mux 純聲音檔）
- `docs/rules/chat.md`：**聊天**（底部選單「通知」改「聊天」、獨立資料庫 learn-chat、速度原則、好友與行動條碼、訊息永久保留、分階段進度）
- `docs/rules/file-manager.md`：**檔案總管**（全站素材照品牌集中、同一份內容只存一份的底層檔案庫、指紋比對與分段續傳、誰看得到五種、品牌訂閱、回收桶、版本、哪裡在用、舊檔盤點；和 Line雲端頻道共用檔案頁與縮放模組）
- `docs/rules/permissions.md`：**功能權限模組**（設定功能頁右上角「編輯」分配誰可以用；新增設定功能頁、後端網址、子分頁／標籤時必讀）
- `docs/rules/same-space.md`：**Line雲端頻道**（課程首頁色帶、只放 Line雲端頻道內容的 YouTube 式動態牆、推薦演算法、後台「Line雲端頻道演算法」設定、行為紀錄）
- `docs/rules/reels-home.md`：**首頁短影音**（IG Reels 式首頁：四個專區的課程影片截 50 秒無限重播、往上滑換下一支、讚／留言／分享＝邀請／加到我的清單、訂閱系列、穿插四格、後台「首頁短影音設定」；公告功能與舊首頁已於 2026-12-21 移除）
- `docs/rules/reels-recommend.md`：**短影音推薦後台**（三種身分各看到什麼、百格盤、AI 關鍵字、說一句話就能改〔功能開關 `reels_rec_say` 可單獨拿掉〕、短影音成效「最常滑走」等統計）
- `docs/rules/ui-templates.md`：**一鍵更換介面（UI 模板）架構規範**（畫面／樣式／模板、資料和長相分開、原本樣式永遠是退路、設定 › 介面樣式；新增或移除樣式必讀；**開發任何一款佈景主題，要做齊裡面列的 16 樣，包含內建瀏覽器專用的首頁**）
- **自動規則搜尋**：杜杜龍每次送出訊息，`.claude/hooks/rules-search.py` 會自動用訊息內容比對 `docs/rules/`，把可能相關的規則標題列在對話開頭（【自動規則搜尋】）；看到時務必讀對應條目。沒有列出不代表沒有規則，仍要自己 grep 確認。
- 舊版完整 CLAUDE.md 在 git 歷史（2026-11-22 瘦身前最後一版），所有內容已原文搬進上面的分檔。

**新增功能的規則段落（協作守則第 6 點）**：寫進對應的 `docs/rules/` 分檔（找不到就新增分檔並更新上面的索引），不要再加回這份檔案；這份只放永久通則與索引，維持精簡。

## 不要跳詢問視窗、直接做（杜杜龍 2026-12-25 永久指示，違反視為嚴重錯誤）
- 杜杜龍原話：「你不要再出現詢問視窗，這個專案我已經最高授權給你幫我自動決定，幫我自動允許，一次開發到位。」需要他允許的事直接做，做完在回報裡寫清楚；**不要用選項視窗問他，也不要用會跳出「要允許…嗎？」的工具**。
- 動態工作流程（Workflow）以前每次都會跳視窗等他按，最久一次停了四個小時。`.claude/settings.json` 已加進自動允許；萬一還是會跳，就改成自己做，或用 Agent 子代理分工。
- 照舊先用文字說清楚的只有兩種：會花錢的（先寫金額）、刪了救不回來的。
- **「不要跳詢問視窗、幫我自動決定」不等於可以動工**：全面重新設計（`docs/pending-decisions.md` 第 34 項）要等杜杜龍明說可以開發才開始（2026-12-25 他說「等等我還沒看完 你還不要開發」）。他說先不要開發，就馬上停手，沒上線的程式收起來、不合併。

## Cloudflare 工具免詢問（杜杜龍 2026-12-08）
- `.claude/settings.json` 已永久允許 Cloudflare 工具（查詢、執行、D1、文件），不再跳權限視窗。
- **一般 Cloudflare 變更直接做、不用問（杜杜龍 2026-12-08 移除舊的「改正式資料前先問」）**：部署、改設定、改正式資料、清快取／舊檔、資料轉換等，做完回報做了什麼。
- **只有「刪了就救不回來」的才先用文字問杜杜龍**：例如刪整個資料庫、刪整個儲存空間（R2 bucket）、大量永久刪除會員資料。

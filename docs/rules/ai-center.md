# AI 中心與 AI 模式（Claude／Cloudflare 一鍵切換）

## AI 模式（杜杜龍 2026-12-16）
- **兩種模式**，存在 `ui_settings.ai_settings` 的 `mode`：
  - `claude`＝Claude 模式。能交給 Claude 的工作（`CLAUDE_JOBS`：EDM 圖片辨識、相簿照片文字辨識、相簿照片場景、EDM 文字整理、關鍵字）**一律用 Sonnet 最新版**（`CLAUDE_MODEL`，目前 `claude-sonnet-5-6`，2026-12-22 由 5.5 換上，價格相同）。杜杜龍原話：「凡是能使用 Claude 的功能，AI 模型都統一使用 Sonnet 的最新版本模型」。
  - `cloudflare`＝Cloudflare 模式。各工作用杜杜龍在畫面上選的 Cloudflare 模型（每日免費額度）。
- **Claude 做不到的固定用 Cloudflare**：逐字稿（語音轉文字）、語意搜尋（向量）。畫面上顯示灰色「只能用 Cloudflare」。
- 舊設定 `freeOnly`：`false`＝Claude 模式，其他＝Cloudflare 模式（`normalizeSettings` 自動轉換）。
- **各工作存的選擇只放 Cloudflare 模型**（`loadStoredSelection` 濾掉 Claude）；`loadSelection`＝「現在實際要用的」，Claude 模式時把 `CLAUDE_JOBS` 換成 `CLAUDE_MODEL`。所有 AI 功能一律用 `loadSelection`。
- 沒有 Claude 金鑰（`ANTHROPIC_API_KEY`）不能切到 Claude 模式（409）。

## 額度用光才切回（杜杜龍 2026-12-16：「把它用光直到無法再用的時候，才自動切換回免費 Cloudflare 模型」）
- 杜杜龍的 Claude 是開發者平台（API）預付額度、沒綁信用卡，用完 Anthropic 自己會停。所以**程式不設每月美元上限**（舊的 25／50／100 美元上限已移除），只記帳（`ai_spend`，給畫面看本月花了多少）。
- **Claude 免費額度標示清楚（杜杜龍 2026-12-23「要顯示 claude 免費額度只有100美元，滿了會自動暫停，然後需要另外儲值付費，標示清楚」）**：「用量」卡 `ClaudeQuota` 顯示總額 100 美元（`CLAUDE_FREE_USD`）、從開始到現在已用多少（`totalSpentMicro`，各月加總）、還剩多少、進度條（剩不到兩成變紅），並寫明「用滿後自動暫停、要另外儲值付費」。這只是顯示，程式不會在 100 美元時自己擋；真正停下來是 Anthropic 說沒有餘額。
- **呼叫 Claude 一律走 `callClaude`**（`ai-models.ts`，用官方 `@anthropic-ai/sdk`），不可自己 fetch。它會：只在 Claude 模式送出；可帶圖片（`images`）；`effort: low`；Sonnet 開「安全審查誤擋時自動換備用模型」（`fallbacks: "default"`）；記帳。
- Anthropic 回「額度不足」（400/402/403 且訊息含 credit balance／billing，`isCreditError`）→ `switchOffClaude`：自動改成 Cloudflare 模式、記下 `autoOffAt`／`autoOffReason`、發站內通知給管理員（type `system`），並丟 `ClaudeExhausted`（是 `AiStopped` 的一種，呼叫端照「額度用完」處理：這張退回排隊）。
- 看圖的三個功能（`edm-vision.ts`、`photo-ocr.ts`、`scene-vision.ts`）：模型是 `claude-` 開頭就走 `callClaude`（同一段提示＋圖片），catch 到 `AiStopped` 先把狀態退回排隊再往外丟。

## 每天試一次自動切回（杜杜龍 2026-12-16 同意）
- 排程 `probeClaudeDaily`（`worker.ts`）：只有「被系統自動切走」（`autoOffAt` 有值）且 `autoReturn` 開著才試；每 20 小時最多試一次（用最便宜的 Haiku 送 "hi"）；成功就切回 Claude 模式並通知。
- **杜杜龍自己按切回 Cloudflare 的不會自動回來**（手動切換會清掉 `autoOffAt`）。

## Claude 投入程度（杜杜龍 2026-12-16：「可否選擇模型的投入程度？低／中／高／超高」）
- `ai_settings.claudeEffort`：`low` 低（預設）／`medium` 中／`high` 高／`xhigh` 超高，選項在 `CLAUDE_EFFORTS`。`callClaude` 每次讀設定送給 Anthropic（`output_config.effort`）。越高想得越仔細，但越慢、越花額度；抄字、整理欄位這類工作用低就夠。

## AI 中心頁面（杜杜龍 2026-12-16 同意：只合併 AI 頁面，搜尋設定與人名關聯規則留在原處）
- 設定頁分組：原「AI 與搜尋」拆成「**AI 中心**」（`admin/ai-models`＝AI 中心、`admin/ai-text`＝AI 辨識與整理，上方同組分頁切換）與「**搜尋**」（搜尋設定、人名關聯規則）。路由名稱不變（權限分配沿用）。
- AI 中心頁（`app/admin/ai-models.tsx`）由上到下：①AI 模式大卡片（Claude／Cloudflare 兩顆大按鈕，按了確認後**立刻生效**；沒有 Claude 金鑰時 Claude 鈕灰色寫「還沒設定金鑰」；被自動切走時顯示橘色說明與上次試的時間；Claude 投入程度、額度恢復自動切回）②AI 每日用量上限（小區塊 `AiQuotaCard`，見最下面）與 Claude 用量③各項 AI 工作（每項顯示現在實際用的模型；只能用 Cloudflare 的寫明原因；展開可選 Cloudflare 模型）④金鑰與連線 ⑤模型總表。除了模式切換，其他修改按下方「儲存」。
- 自動切換的站內通知連到 `/admin/ai-models`。

## Claude 能做的全部優先用 Claude（杜杜龍 2026-12-21）
- 杜杜龍：「如果 Claude 能做，就全部優先改用 Claude；預設就是把額度一百美元用光為止，用完自動切回預設模型；後台要能一鍵切回。」
- 一鍵切換＝AI 中心頁最上面的「AI 模式」（Claude／Cloudflare），不另做新頁。用完自動切回 Cloudflare、每天試一次切回，照上面原本的規則。
- 2026-12-21 補上「AI 挑封面」看圖打分數：Claude 模式時改用 `callClaude`（同一段提示＋影格圖片），Cloudflare 每日點數上限不再擋這個排程（人物偵測 DETR 仍用 Cloudflare，2026-12-24 起一樣要經過每日上限；用完時 Claude 模式只是跳過找人，不停排程）。
- 目前 Claude 模式涵蓋：EDM 圖片辨識、相簿照片文字與場景、EDM 文字整理、關鍵字、逐字稿摘要、逐字稿詞庫建議、AI 挑封面。只能用 Cloudflare 的：語音轉文字、語意搜尋向量、封面人物偵測。
- **各項 AI 工作要列齊（杜杜龍 2026-12-22「內容是舊的，AI 挑封面就沒有被列入」）**：每項都寫「用在哪些功能」。能在這頁選模型的登記在 `AI_JOBS`（`uses`／`files`）；自己有設定頁或固定模型的（逐字稿校對、AI 挑封面看圖評分、AI 挑封面找人）登記在 `AI_EXTRA_JOBS`，現在用的模型與開關狀態由 `aiModelsView` 即時算，點了去它的設定頁。**新增任何會呼叫 AI 的功能都要登記**，`tests/ai-models.test.ts` 會掃描程式，漏登記就不通過。

## 每日用量上限（杜杜龍 2026-12-24，違反視為嚴重錯誤：不可以在杜杜龍不知情時產生費用）
起因：2026-12-22 18:03（台灣時間）在「逐字稿批次」按下全站全部開始（1,028 支），當時「允許超過免費額度」開著、只有每月 5 美元上限、沒有每天上限，約 6 小時轉了 152 小時錄音、多花約 4.6 美元。那個開關已永久移除。

**規則**
1. **唯一入口＝`core/ai-gate.ts` 的 `runAi()`**。任何程式都不可以自己寫 `env.AI.run(`，`tests/ai-gate.test.ts` 會掃描整個 `src`，多一個就不通過。聲音轉文字一律再走 `core/ai-speech.ts` 的 `hear()`。
2. 每日上限存 `ui_settings.ai_quota.dailyCap`，預設 9,000 點（`AI_CAP_DEFAULT`）；Cloudflare 每天免費 10,000 點、整個帳號共用，台灣早上 8:00（UTC 0:00）重新計算；轉一分鐘錄音 46.63 點；超過的每 1,000 點 0.011 美元。
3. **先扣再呼叫**：照「最多會用到多少」預扣，用**一個條件式 UPDATE**（`ai_usage.neurons + 這次 <= 上限`）完成，扣成功才呼叫，同時跑很多件也不會超過。呼叫完照實際用量修正；確定沒執行的退回；逾時、斷線這種不確定的不退。新的 AI 工作要給 `work`（分鐘數／token／圖片張數），寧可多估。
4. **讀不到上限、讀不到用量、寫不進去：一律停（`AiStopped`，reason `unreadable`）**，不可以放行。
5. 額度用完丟 `AiStopped`（reason `quota`，文字 `AI_WAIT_TEXT`「今天的免費額度用完了，明天早上 8 點後自動繼續」）：呼叫端要把工作留在原地排隊，**不可以標成失敗、不可以一直重試**。早上 8:00 後由排程自動接著做。
6. **失敗重試最多 3 次**（`AI_RETRIES`，`ai_tries` 以 `item` 累計），每次重試都要重新扣額度；試滿丟 `AiFailed.gaveUp`。
7. **同一段聲音只轉一次**：`hear()` 用內容的 SHA-256 查 `ai_speech`，轉過就直接用原本的結果，不扣額度。以前轉好的由排程慢慢補登記雜湊值（`backfillHashes`，只讀 R2，不呼叫 AI）。
8. 要超過免費額度只有兩條路，都要杜杜龍看過金額：
   - **調高每日上限**：畫面先列「原本 → 改成」，按「確認修改」才生效；超過 9,000 要先寫明每天最多可能多花多少，伺服器核對 `agreeUsd` 相同才改。
   - **「需付費」**（按鈕文字固定用這三個字，`PAY_LABEL`）：按下先跳確認視窗，列出幾支、總長度、最高金額（US$ 與 NT$），按「同意付費」才執行。兩步：`POST /admin/ai-quota/quote` 存一張報價（`ai_grants`）→ `approve` 由同一位超級管理員、15 分鐘內、帶同一個金額，伺服器核對過才生效（24 小時內有效）。每一次呼叫都在同一個 UPDATE 檢查「同意還有效、檔案在同意書裡、不超過同意的金額」，到了就停。只在網頁擋不算數。預覽版不能付費。
   - 兩條路合計還受「每月最多多花多少」（`media_tr_settings.monthlyUsd`，5 美元）限制。每月以 UTC 月份計算，不是帳單月。
9. 通知：用到 80%、用完各一次，同一天不重複（`ai_usage.warn_at／full_at` 搶到的才發；一口氣就用完的只發「用完」）。逐字稿最多用每日上限的 `freeShare`（90%），其餘留給別的 AI 功能，所以逐字稿用到那個比例就會停、就算「用完」。
10. 後台小區塊只有一份：`apps/mobile/src/features/admin/ai-quota.tsx` 的 `AiQuotaCard`（AI 中心與逐字稿批次共用）。分配到這兩頁權限的人只能看，改上限與付費只有超級管理員本人。
11. **後台頁面自動更新一律用 `lib/poll.ts` 的 `usePoll`**：最少隔 15 秒，切到別的 App、別的分頁、被別頁蓋住時完全停止。自動更新的網址不可以重算全站總計（逐字稿批次用 `?live=1`）。
12. 測試一律用假的 AI（`tests/ai-gate.test.ts`），不可以真的呼叫。

**目前會呼叫 Cloudflare AI 的程式（全部經過 `runAi`）**：逐字稿批次 `core/media-tr.ts`、單章節逐字稿 `transcribe.ts`、雲端頻道逐字稿與摘要 `core/locker-transcribe.ts`、逐字稿改錯字 `core/tr-edits.ts`、AI 整理與關鍵字 `core/ai-ask.ts`、語意搜尋 `semantic-search.ts`、海報辨識 `edm-vision.ts`、海報文字整理 `edm-structure.ts`、相簿照片文字 `photo-ocr.ts`、相簿場景 `scene-vision.ts`、日期浮水印與雲端頻道海報（走 `askVision`）、AI 挑封面與找人 `core/cover-pick.ts`、AI 中心的測試連線 `ai-models.ts`。新增時要更新這一行。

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
- AI 中心頁（`app/admin/ai-models.tsx`）由上到下：①AI 模式大卡片（Claude／Cloudflare 兩顆大按鈕，按了確認後**立刻生效**；沒有 Claude 金鑰時 Claude 鈕灰色寫「還沒設定金鑰」；被自動切走時顯示橘色說明與上次試的時間；Claude 投入程度、額度恢復自動切回）②用量（Claude 本月約多少美元、Cloudflare 今天點數與每日上限）③各項 AI 工作（每項顯示現在實際用的模型；只能用 Cloudflare 的寫明原因；展開可選 Cloudflare 模型）④金鑰與連線 ⑤模型總表。除了模式切換，其他修改按下方「儲存」。
- 自動切換的站內通知連到 `/admin/ai-models`。

## Claude 能做的全部優先用 Claude（杜杜龍 2026-12-21）
- 杜杜龍：「如果 Claude 能做，就全部優先改用 Claude；預設就是把額度一百美元用光為止，用完自動切回預設模型；後台要能一鍵切回。」
- 一鍵切換＝AI 中心頁最上面的「AI 模式」（Claude／Cloudflare），不另做新頁。用完自動切回 Cloudflare、每天試一次切回，照上面原本的規則。
- 2026-12-21 補上「AI 挑封面」看圖打分數：Claude 模式時改用 `callClaude`（同一段提示＋影格圖片），Cloudflare 每日點數上限不再擋這個排程（人物偵測 DETR 仍用 Cloudflare，耗點極少）。
- 目前 Claude 模式涵蓋：EDM 圖片辨識、相簿照片文字與場景、EDM 文字整理、關鍵字、逐字稿摘要、逐字稿詞庫建議、AI 挑封面。只能用 Cloudflare 的：語音轉文字、語意搜尋向量、封面人物偵測。
- **各項 AI 工作要列齊（杜杜龍 2026-12-22「內容是舊的，AI 挑封面就沒有被列入」）**：每項都寫「用在哪些功能」。能在這頁選模型的登記在 `AI_JOBS`（`uses`／`files`）；自己有設定頁或固定模型的（逐字稿校對、AI 挑封面看圖評分、AI 挑封面找人）登記在 `AI_EXTRA_JOBS`，現在用的模型與開關狀態由 `aiModelsView` 即時算，點了去它的設定頁。**新增任何會呼叫 AI 的功能都要登記**，`tests/ai-models.test.ts` 會掃描程式，漏登記就不通過。

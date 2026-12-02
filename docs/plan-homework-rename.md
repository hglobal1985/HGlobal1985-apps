# 繳作業（check）全面更名為 homework — 計畫與進度

杜杜龍 2026-12-02 決定：所有英文名稱 check 統一改成 **homework**。範圍＝全部（網域、Worker、D1、R2、程式資料夾與套件名、app_id、中央登記、文件）；舊網址 `check.hglobal1985.com` **直接停用，不轉址**；舊資源**不保留**（尚未對外公開、只有內部測試），但仍要「新資源跑通、資料核對無誤」之後才刪舊的。畫面上的中文「繳作業」不變。

> 一個對話只做一個階段（對話省額度）。做完把進度勾在這裡，並寫回 `hglobal1985/id` Issue #2。

## 現況對照（舊 → 新）
| 項目 | 舊 | 新 |
|---|---|---|
| 網域 | check.hglobal1985.com | homework.hglobal1985.com |
| Worker | `check` | `homework` |
| D1 | `check`（id 見 `apps/check-api/wrangler.jsonc`） | `homework` |
| R2 | `check` | `homework` |
| 程式資料夾／套件 | `apps/check-api`、`apps/check-app`、`@check/api`、`@check/app` | `apps/homework-api`、`apps/homework-app`、`@homework/api`、`@homework/app` |
| app_id（中央登記） | `check` | `homework` |
| Secrets | `APP_BRIDGE_SECRET`、`CENTRAL_SERVICE_SECRET`、`CENTRAL_WEBHOOK_SECRET`、`VAPID_PRIVATE_JWK` | 新 Worker 重設（值無法從舊 Worker 讀出） |
| 寫死網址的程式 | `check-api/src/core.ts`（SITE、PUSH_SUBJECT）、`check-app/src/central/config.ts`、`check-app/src/lib/app-assets.ts`、`launch/src/check-notices.ts` | 全改新網域 |

KV `SHARED` 是多個 App 共用，不改名、不刪。寄信寄件者 `noreply@learn.hglobal1985.com` 不變。

## 階段（照順序，每階段做完回報）
- [ ] **1. 中央（hglobal1985/id）**：先確認中央能不能在後台新增 app_id `homework`（ADR 0011：App 登記在資料庫），並把 `check` 的登記（scope、webhook、巡檢、備份等設定）複製到 `homework`；會員授權、`app_id` 綁定的舊資料（同意紀錄、nonce、稽核）要查清楚怎麼處理（不可直接改正式資料；需要的話先備份）。結論寫進本檔。
- [ ] **2. 程式更名**（行動大學 repo，一個 PR）：資料夾與套件名、`wrangler.jsonc`（name、routes、D1、R2 名稱）、`APP_ID`、所有寫死網址、`safe-deploy` 與 `package.json` 的 workspace／腳本、CI、`docs/`（含 `docs/rules/check-app.md` 改名 `homework-app.md` 並更新 CLAUDE.md 索引與 `docs/rules/new-app.md`）、行動大學的 `check-notices.ts`／通知頁橋接。先 grep 全部 `check` 再改，注意不要誤改一般英文單字 check。
- [ ] **3. 建新資源**：建 D1 `homework`、R2 `homework`；套用 migrations；**把舊 D1 資料與 R2 檔案複製到新的**（D1 用匯出匯入、R2 逐一複製），逐表核對筆數。
- [ ] **4. Secrets（需杜杜龍）**：中央為 `homework` 重新產生 webhook 簽章與服務金鑰；杜杜龍把 `CENTRAL_SERVICE_SECRET`、`CENTRAL_WEBHOOK_SECRET`、`APP_BRIDGE_SECRET`（與 `learn` 同一組）、`VAPID_PRIVATE_JWK` 貼到新 Worker（AI 不經手、不貼進對話）。推播金鑰若換了，已訂閱的裝置要重新訂閱。
- [ ] **5. 部署新 Worker 與網域**：部署 `homework`，綁定 homework.hglobal1985.com；行動大學改指向新網域並部署；中央 webhook 網址改新的；實測登入、繳作業、通知橋接、每週備份、還原畫面。
- [ ] **6. 停用舊的**：停用 check.hglobal1985.com、刪除舊 Worker `check`、舊 D1 `check`、舊 R2 `check`（刪除前再核對一次新資源資料完整；不動帳號內其他既有資源）。
- [ ] **7. 收尾**：更新串接指令與 `INTEGRATED_VERSION` 相關文件、Issue #2 回報、確認 `/version` 回報新 sha。

## 風險提醒
- 階段 3～5 之間，繳作業系統會有一小段時間無法使用（內部測試階段，可接受）；不要在別的對話同時改繳作業。
- app_id 一改，舊的登入狀態／同意紀錄可能失效，會員要重新登入一次。
- 階段 6 刪除是不可逆的，一定要先完成階段 5 的實測與資料核對。

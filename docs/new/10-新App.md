# 新增一款 App 的範本

一款新 App ＝ 一個伺服器（Worker）＋一個前台，登入、會員名冊、元件和介面都是現成的。照抄對象：`apps/learn`（伺服器）、`apps/app`（前台）。先問杜杜龍的只有：名稱、代號、網址、放哪一個 Cloudflare 帳號。

## 1. 登記（只登記在一個地方）
後台「系統 › App 登記」：名稱、圖示、網址、登入完轉回哪裡（`callback`）、可以查會員哪些欄位、鑰匙。登記好以後，會員的「我的 App」、登入畫面、改名換圖示全部跟著走（`apps/id/src/registry.ts`）。程式裡要寫完整網址只能從 `packages/shared/src/sites.ts` 拿。

## 2. 登入和會員（`packages/member-kit`）
| 要做的 | 用什麼 |
|---|---|
| 按 LINE／Google／Apple 登入 | 整頁轉到 `https://id.hglobal1985.com/go/<line｜google｜apple｜auto>?app=代號&state=…&back=…`，回來用 `session/redeem` 換成登入，放 Cookie（`apps/learn/src/domains/session/`） |
| 每個請求認出是誰 | `readSession()`：讀自己資料庫裡的登入，名片十秒內不重問；會員中心沒回答＝暫時不知道，**不可以當成登出** |
| 名字、頭像、獎銜、中心、上下線、誰有哪些職務 | `Roster`（名冊窗口，唯讀）；連不到會丟 `RosterDown`，畫面照常，名字先用上次的 |
| 改名、合併、刪除、換中心、登出 | 名冊事件 `roster.events(after)` 照號碼一件一件做（`apps/learn/src/domains/members/follow.ts`）；自己的資料表只存會員編號，不存名字。登出（`signout`）要叫 `endCopies()` 把自己的登入抄本標成結束 |
| 會員資料的畫面 | 直接用 `apps/app/src/features/account/`，送到 `/id/<路徑>`，伺服器轉給會員中心 |

- **同一個 Cloudflare 帳號**：`wrangler.jsonc` 綁 `hglobal-roster`（名冊）和 `hglobal-id` 的 `Internal`（內部連線，不用鑰匙）。
- **不同帳號（例如繁星回聲）**：走 `https://id.hglobal1985.com` 的對外窗口，每款 App 一把自己的鑰匙，只查得到登記過的欄位，永遠沒有電話、生日、信箱（`docs/new/04-會員.md`）。
- 只要「用寰宇帳號登入」、不需要會員資料的外站：OpenID Connect，只給編號、名字、頭像。
- 自己有一份帳號資料的 App：認人、連結、合併照九條做（杜杜龍 2026-12-27），正本在 `apps/id/src/handoff.ts` 的 `ACCOUNTS`，說明見 `docs/rules/member-central.md` 最後一段。

## 3. 伺服器（照 `apps/learn/src/kernel`）
一個功能一個資料夾 `domains/<名稱>/`：網址、資料表、每日工作、通知、備份規則都寫在自己的 `index.ts`（`02-伺服器.md`）。資料表一定要寫備不備份、哪一欄是會員編號、有沒有存檔案。會花錢的背景工作先問 `apps/guard`。

## 4. 前台（照 `apps/app`）
元件只從 `@kit/*` 拿（`packages/kit`），長相由佈景的十六個插座決定（`05-前台.md`）。第一次下載不可以超過 220 KB，超過就打包不過。

## 5. 五個現成的接口
| 接口 | 給誰用 | 在哪裡 |
|---|---|---|
| 介面 | 新 App 用同一套佈景、元件 | `packages/kit/src/skin/types.ts` |
| 學習紀錄 | 繳作業、成功殿堂查誰學了多少 | 行動大學的內部連線 `POST /api/v3/learning/people`（格式 `packages/shared/src/learn-window.ts`） |
| 成功榜 | 成功殿堂放個人榜、中心榜 | `GET /api/v3/learning/boards/<member｜center>`，之後加新的榜格式不變 |
| 花園 | 繳作業的花園、行動大學首頁的樹 | 各自留著自己的資料，用會員編號對得起來 |
| 名稱、圖示、網址 | 每一款 App | 會員中心的「App 登記」 |

## 6. 通知
行動大學收得到別款 App 的通知：`POST /api/v2/internal/notices`（兩邊共用一把鑰匙）；會員中心的通知用 `notices/list` 照號碼拿。

## 7. 上線
- 部署照 `apps/learn/scripts/deploy.mjs`：先檢查、打包、自己試新版，不通過不換版；壞了自己換回上一版。鑰匙只存在 Cloudflare，不寫進程式。
- 健康看板（`apps/learn/src/domains/ops/apps.ts`）加一行，之後它壞了會通知。
- `scripts/check-new.mjs` 加上這款 App 的型別和測試。
- 上架 App 商店之前先問杜杜龍。

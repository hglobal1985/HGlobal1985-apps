# 用量保全（Worker `hglobal-guard`）

每 5 分鐘檢查整個寰宇 Cloudflare 帳號的用量，換算成錢，異常就寄信，必要時要求 App 暫停背景工作（杜杜龍 2026-12-24）。
2026 年底從會員中心的舊程式庫搬過來，判斷規則和通知的文字都沒有改；設計的理由見舊程式庫 `docs/adr/0070-usage-guard.md`。

| 檔案 | 做什麼 |
|---|---|
| `src/prices.ts` | 官方額度與價錢（**改價時只改這裡**，並更新查證日期） |
| `src/apps.ts` | 有哪些 App、各自的資料庫與程式、可不可以暫停 |
| `src/usage.ts` | 查用量、換算成錢 |
| `src/judge.ts` | 決定要不要通知、要不要暫停（只有判斷，不碰網路） |
| `src/guard.ts` | 一輪檢查、寄信、「雲端花費」頁要的資料、恢復 |
| `src/store.ts` | 資料表與加密 |
| `src/index.ts` | 排程與兩個內部入口：`Settings`（後台）、`Gate`（各 App） |

- **新增 App、資料庫、Worker**：改 `src/apps.ts`（沒登記，測試會擋下）。會員登入、看課程所在的功能絕對不可以靠 `Gate` 決定能不能用。
- **測試**：`npm test -w @hg/guard`。`tests/sample.ts` 是 2026-12-24 的真實用量，和手算的帳單核對過。
- **部署**：`npm run deploy -w @hg/guard`。帳號編號由環境帶入，不寫進檔案。
- **金鑰**：只能在後台「雲端花費」頁貼，不可以寫進程式、對話或日誌。
- **不要碰**繁星（starry.phd）的 Cloudflare 帳號，它有自己的保全。

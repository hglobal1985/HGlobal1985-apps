# 繳作業系統「設計預覽圖」產生器（只產生預覽圖，不是 App 程式）

杜杜龍選風格、選版面時看的圖都是用這些腳本畫的（HTML＋SVG，用 Playwright 截圖）。圖本身不存 repo（會過期），要重畫就跑腳本。

| 腳本 | 內容 | 執行 |
|---|---|---|
| `styles-batch1.mjs` | 第一批五款風格設計板：水彩手繪、黏土立體、國風剪紙、粗框潮流、霓虹夜光 | `node styles-batch1.mjs <輸出資料夾>` 產生 wc/clay/pc/br/nl.html |
| `styles-batch2.mjs` | 第二批五款：蠟筆塗鴉、摺紙幾何、和風浮世繪、孔版印刷、毛氈刺繡（杜杜龍選了**蠟筆塗鴉**，已做成 App 風格 `crayon`） | `node styles-batch2.mjs <輸出資料夾>` 產生 cr/fd/uk/rs/ft.html |
| `home-layouts-AE.mjs` | 蠟筆風格首頁五種版面：A 蜿蜒小徑、B 浮空花園島、C 俯視花壇田、D 橫向農村、E 成長大樹（杜杜龍喜歡 E 的概念） | `node home-layouts-AE.mjs <輸出資料夾>` 產生 A–E.html |
| `home-garden-G1-G5.mjs` | **凡爾賽花園首頁五種版面**：G1 正面全景、G2 鳥瞰星形、G3 噴水池特寫、G4 長軸大道、G5 成長相簿（等杜杜龍挑選） | `node home-garden-G1-G5.mjs <輸出資料夾>` 產生 G1–G5.html |
| `home-ada-L1-L2.mjs` | **美國總部亞達城**首頁預覽（已做成 App 風格 `ada`）：L1 空拍廣場（3／6／9 堂）、L2 交誼廳內部 | `node home-ada-L1-L2.mjs <輸出資料夾>` 產生 L1-3／L1-6／L1-9／L2.html |
| `shot-styles.mjs`／`shot-home.mjs` | 用 Playwright 把 html 截成 png（`node shot-home.mjs <資料夾> G1,G2`） | 要把 Playwright 的路徑改成這台機器的（預設 `/opt/node-tools/`） |

素材畫法：`styles-batch*.mjs` 裡的 `ELEMENTS` 是 12 個道具（種子、發芽、花苞、開花、結果、枯萎、金幣、出貨箱、信箱、獎盃、禮物、小雞）的共同形狀；`home-*.mjs` 另外畫了宮殿、噴水池、花壇、雕像等。App 裡真正的蠟筆素材在 `apps/homework-app/src/farm/crayon.ts`。

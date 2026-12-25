# 進度筆記：4 編（編輯工作室、影片圖片、匯入、AI 逐字稿、檔案庫、人物）

對話被壓縮後先看這份。資料夾 `/home/user/wt/studio`，分支 `w/studio`，本機埠 8850–8859，資料表編號 0400–0499。

## 順序與進度
- [x] 1 `media`：公開圖片、縮圖、下載、聲音、Mux、固定縮圖；搬資料 `media.mjs`（AI 挑封面、封面庫、開場短影音後台在第 5 段）
- [ ] 2 `studio` 讀寫＋`ai` 唯一出口與額度
- [ ] 3 編輯工作室畫面
- [ ] 4 `files`、`people`、問 AI
- [ ] 5 `imports`、逐字稿、字幕校對、重點卡小測驗、開場短影音後台
- [ ] 6 少用的後台頁、`4-編.md` 打勾

## 設計決定
### 圖片（`apps/learn/src/domains/media`）
- 公開圖片不查資料庫：邊緣快取 → 存好的縮圖（R2 `thumbs/…`）→ 讀原圖現做。R2 有就給、沒有就 404；編輯中還沒發布的新圖也看得到，刪掉的圖 30 天後真的消失。
- 縮圖寬度固定 160（頭像，正方形對臉）、320、960、1280、1600；前台 `packages/kit/src/ui/media-url.ts` 的 `WIDTHS` 要一樣。
- 搬家前已經做好的 4,500 張縮圖繼續用：設定 `thumbs.kept` 記著舊的簽名；只有改了格式或畫質才重做。每月額度 5,000 張記在 `thumb_use`（一句原子寫入），相簿最多用 70%。
- 旋轉、模糊、亮度、邊框這些縮圖微調從來沒人用（全是預設值），拿掉。
- 上傳同一張圖直接沿用（`images.hash`），取代每晚比對；換掉、刪掉的圖一律 `dropImages`：還有人用就不動，沒人用進回收桶 30 天。「有沒有人用」讀全部區 `tables.ts` 的 `files`。
- 開場短影音放 `clip/`，網址 `/api/v3/media/clip?k=…`。
- 對外連線一律用 `net.fetch`（`domains/media/net.ts`），測試好換掉。
- 固定縮圖：`lessons.still_due`＝什麼時候該抓；存教材的 batch 放 `stillStmt(...)`，再排 `media.still` 工作馬上抓；每 10 分鐘補抓，最多五次。
- 別區要存圖：`saveImage(c, 圖, { folder, id, kind, by })`；換掉或刪掉：`c.after(dropImages(c, [舊鑰匙]), "收舊圖")`；復原：`keepImages(c, [...])` 放進同一個 batch。
- 別區要給檔案網址：`openFile(c, {...}, play)`（自己先檢查權限）；聲音 `audioUrl(env, key)`；Mux `muxPlay(env, ref, { from, to })`。

## 動到的共用檔案
- `packages/shared/src/cloud.ts`：`ImagesBinding.transform` 多 `gravity`、`blur`。
- `packages/kit/src/ui/media-url.ts`：縮圖寬度改成五種（160、320、960、1280、1600），選寬度的門檻 0.9 → 0.8。
- `packages/devkit/src/stores.ts`：多 `fakeImages()`（測試用的假縮圖服務）。

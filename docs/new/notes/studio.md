# 進度筆記：4 編（編輯工作室、影片圖片、匯入、AI 逐字稿、檔案庫、人物）

對話被壓縮後先看這份。資料夾 `/home/user/wt/studio`，分支 `w/studio`，本機埠 8850–8859，資料表編號 0400–0499。

## 順序與進度
- [x] 1 `media`：公開圖片、縮圖、下載、聲音、Mux、固定縮圖；搬資料 `media.mjs`（AI 挑封面、封面庫、開場短影音後台在第 5 段）
- [x] 2 `studio` 讀寫＋`ai` 唯一出口與額度
- [x] 3 編輯工作室畫面（電腦三欄的中間預覽等課程頁）
- [x] 匯入：`domains/imports`、`features/studio/imports`、後台「匯入」「重複的影片」、搬資料 `studio.mjs`
- [ ] 4 `files`、`people`、問 AI
- [x] 開場短影音後台
- [ ] 5 逐字稿、字幕校對、重點卡小測驗
- [ ] 6 少用的後台頁、`4-編.md` 打勾

## 設計決定
### 圖片（`apps/learn/src/domains/media`）
- 公開圖片不查資料庫：邊緣快取 → 存好的縮圖（R2 `thumbs/…`）→ 讀原圖現做。R2 有就給、沒有就 404；編輯中還沒發布的新圖也看得到，刪掉的圖 30 天後真的消失。
- 縮圖寬度固定 160（頭像，正方形對臉）、320、960、1280、1600；前台 `packages/kit/src/ui/media-url.ts` 的 `WIDTHS` 要一樣。
- 搬家前已經做好的 4,500 張縮圖繼續用：設定 `thumbs.kept` 記著舊的簽名；只有改了格式或畫質才重做。每月額度 5,000 張記在 `thumb_use`（一句原子寫入），相簿最多用 70%。
- 旋轉、模糊、亮度、邊框這些縮圖微調從來沒人用（全是預設值），拿掉。
- 上傳同一張圖直接沿用（`images.hash`），取代每晚比對；換掉、刪掉的圖一律 `dropFiles`：還有人用就不動，沒人用進回收桶 30 天。「有沒有人用」讀全部區 `tables.ts` 的 `files`。
- 開場短影音放 `clip/`，網址 `/api/v3/media/clip?k=…`。
- 對外連線一律用 `net.fetch`（`kernel/net.ts`），測試好換掉。
- 固定縮圖：`lessons.still_due`＝什麼時候該抓；存教材的 batch 放 `stillStmt(...)`，再排 `media.still` 工作馬上抓；每 10 分鐘補抓，最多五次。
- 別區要存圖：`saveImage(c, 圖, { folder, id, kind, by })`；換掉或刪掉：`c.after(dropFiles(c, [舊鑰匙]), "收舊圖")`；復原：`keepFiles(c, [...])` 放進同一個 batch。
- 別區要給檔案網址：`openFile(c, {...}, play)`（自己先檢查權限）；聲音 `audioUrl(env, key)`；Mux `muxPlay(env, ref, { from, to })`。

## 動到的共用檔案
- `packages/shared/src/cloud.ts`：`ImagesBinding.transform` 多 `gravity`、`blur`。
- `packages/kit/src/ui/media-url.ts`：縮圖寬度改成五種（160、320、960、1280、1600），選寬度的門檻 0.9 → 0.8。
- `packages/devkit/src/stores.ts`：多 `fakeImages()`（測試用的假縮圖服務）。

## AI（2026-12-25 夜，伺服器）
**唯一出口**：`domains/ai/gate.ts` 的 `runAi`（Cloudflare）和 `claude.ts` 的 `callClaude`。測試 `ai.test.ts` 第 1 項會掃全部程式，別的地方直接叫就不過。平常不用叫這兩個，叫 `ask.ts`：
```ts
const text = await ask(j, { job: "words", system, prompt, maxTokens: 800, item: "tr:影片:3" }); // 文字
const obj = jsonIn(text);                                                                      // 回答裡的 JSON
```
- `job` 一定要在 `packages/shared/src/ai-models.ts` 的 `AI_JOBS` 登記（名稱、說明、用哪一種模型、能不能交給 Claude）。`item` 給了＝同一件最多再試三次。
- 丟 `AiStopped`＝今天額度用完、讀不到額度、模型不能用：**留在原地排隊，不算失敗**。丟 `AiFailed`＝這一次沒做成，`gaveUp` 是試滿了。
- 做得比較多的背景工作先問 `await hasRoom(j, 90)`（用到九成就先停，留給會員）。
**會員一天幾次**：`uses.ts`。種類登記在 `packages/shared/src/ai.ts` 的 `AI_USES`，沒登記的型別就過不了。
```ts
const back = await takeUse(c, { card: c.viewer, guest: c.guest }, "askCourse"); // 不能用、用完了會直接回錯誤
try { … } catch (e) { await back(); throw e; }                                  // 沒回答成功就還給他
```
畫面按之前先問 `GET /api/v3/ai/left?use=askCourse,cards`（每一種：上限、用掉、還剩；`null`＝不限）。
**後台**（畫面由別人做的先看這裡）：
- 「AI 使用次數」`/admin/ai-uses`（頁面代碼 `ai.uses`）：`GET /admin/ai/uses` → `AiUsesView`；`PUT` 送 `{ ver, change: { askCourse: { ranks: { "*": 1, Platinum: 2 }, others, guest, perYear } } }`（`ranks` 沒寫的那一級跟比他低一級的一樣，`"*"`＝最低起點，0＝不能用）；單獨給某一位 `PUT /admin/ai/uses/extra { member, use, n, note }`（`-1` 不限、`null` 拿掉）。都可以復原。
- 「AI 中心」`/admin/ai`（代碼 `ai`）：`GET /admin/ai` → `AiView`；`PUT { ver, change, agree }`，調高上限時 `agree` 要帶畫面上寫的金額 `{ day: extraUsd(daily), month: monthUsd }`，對不上回 409 `agree`；`POST /admin/ai/test` 試一下通不通。
- 型別和說明都在 `packages/shared/src/ai.ts`、`ai-models.ts`；數字怎麼算在 `aiAllowance`。
**看圖**：`pictures.ts` 每 10 分鐘讀 `albums/texts.ts` 排隊的圖，海報讀字＋日期＋照欄位整理（設定 `posterFields`），照片讀字＋場面。別區要直接讀一張圖用 `readPoster(b, image, 上傳時間)`、`readPhoto(b, image)`，圖先過 `forAi`（縮小、轉 JPEG）。

## 帶頭的、別人交代的（還沒做到那裡）
- 開場短片（`clips` 表）新增、換片、刪除、排序寫完都要 `bump("reels")`；做開場短影音後台之前先併主分支（短影音伺服器在 `apps/learn/src/domains/reels`）。
- 關鍵字詞庫、字幕、AI 挑的精彩秒數（`ai_sec`）做完，直接用 SendMessage 告訴幫手 2（`a3bf978e1a8c48ccb`）從哪個函式或欄位接。
- AI 中心、AI 使用次數兩頁的畫面都由幫手 4 畫（後來又改的）；我專心做課程編輯 → 系列、品牌、開場短影音、匯入、逐字稿。
- 審核群組 2026-12-13 已取消：欄位、資料表欄位都拿掉了；要指定誰審核用「這一堂的幫手」勾「可以審核」；另有 `POST /courses/:id/helper-invites`（24 小時、只能用一次的邀請網址，幫手 3 做的）→ 畫面放一顆「邀請幫手」。

## 還沒接、要記得的（帶頭的轉告）
- **搜尋**：做逐字稿時，把「影片裡講過的話」（逐字稿）和「意思相近」（語意）登記到自己這一區的 `Domain.seek`（格式在 `apps/learn/src/kernel/sources.ts`）；結果一定要經過「誰看得到」。
- **關鍵字**（資料表 `0314_words.sql` 和搬資料）由幫手 4 做，我不用做。做逐字稿時：把 `apps/learn/src/domains/words/lines.ts` 的 `lines.of` 接上（給他一支教材的逐字稿文字）；逐字稿存好後排一件 `words.play` 工作，關鍵字就會自動再讀一次。
- 字幕、`ai_sec` 做完，直接告訴幫手 2 從哪個函式或欄位接。
- 開場短影音（`clips`）新增、換片、刪除、排序寫完都要 `bump("reels")`。

## 開場短影音後台（2026-12-25）
- 伺服器 `domains/media/openers.ts`（網址 `/admin/openers`）、檢查上傳的檔案 `mp4.ts`（播放資訊要在最前面，不然退回）；規則和數字只有一份 `packages/shared/src/openers.ts`。
- 剪片在瀏覽器裡做：`features/admin/openers/cutter.web.ts` 用開源套件 `mediabunny`（選了影片才下載，不在第一次下載的那一包）。輸出 H.264 720p 30 格、每 1 秒一張完整畫面、播放資訊在最前面、拍攝地點和手機型號拿掉；聲音本來就是 AAC 就原樣放（舊 iPhone 沒有聲音壓縮器也能用）。
- 封面＝第一格（寬 540，WebP，存不出來就 JPEG）；第一格全黑才往後找。
- 上傳後沒有發布的檔案記在 `images`（kind `clip`），七天後自動收走；系列或品牌刪掉，晚上收走它的短片。

## 匯入（2026-12-25）
- 規則（名稱、篩選、放哪裡）只有一份：`packages/shared/src/imports.ts`；預覽、按「加入」、自動檢查都用 `takeIn`。原本的教材不會被移動、改名（除非名稱還是當時自動取的）。
- `sync_items` 記得每張卡加過哪些：刪掉的不會再加回來；「把刪掉過的加回來」才會。合併重複影片時不要的那一支也記在這裡。
- 編輯畫面貼播放清單：先放進還沒發布的修改，**發布成功後**才 `POST /imports/syncs`（`Desk.after` → `imports/start.ts`）；按復原會一起拿掉。
- 自動檢查：每 10 分鐘最多做 2 份；讀不到明天再試，連續 3 次才列進「主動提醒」。
- 雲端硬碟挑檔案由瀏覽器直接向 Google 拿檔案，通行證不經過我們的伺服器（`features/files/google-drive.web.ts`）。
- 合併重複影片 11 分鐘後（過了可以復原的時間）才搬讚、留言、觀看進度、分享編號。

## 演練站要測什麼、怎麼看成功（要有真的鑰匙，由帶頭的測）
| 要測的 | 怎麼做 | 成功的樣子 |
|---|---|---|
| 上傳大檔 | 編輯課程 › 新增教材 › 選檔案，挑一個 200 MB 以上的 PDF 或 PPT；傳到一半關掉再選同一個檔 | 進度條會動；第二次從剛剛停下的地方接著傳；加進去、發布後在課程頁點得開 |
| 聲音檔 | 選一個 MP3 或 M4A | 標題＝檔名、自動帶出長度；設定裡按「播來對時間」聽得到 |
| 錄音 | 用手機按「錄音」，講十秒，按停 | 收進來一筆聲音，iPhone 和安卓都播得出來 |
| Mux 影片 | 超級管理員貼上 Mux 播放編號 | 帶出標題、長度；挑封面看得到畫面；播放範圍的小圖有畫面 |
| 乾淨世界影片 | 貼一支公開影片的網址、一支「分享 › 複製連結」的短網址 | 帶出標題、長度、封面，課程頁直接播得出來 |
| YouTube 封面截圖 | 新增一支 YouTube 影片後發布，等十分鐘 | 教材列的小圖從灰色變成影片中間的畫面 |
| 剪圖 | 換封面 › 選一張照片，拖一拖、放大，按完成 | 封面是剛剛框的那一塊，清楚、沒有變形 |
| YouTube 播放清單 | 編輯一張測試的卡 › 新增教材 › 貼一份公開的播放清單 › 設定、挑選 › 加入 › 發布 | 支數、名稱、日期、長度都對；發布後管理中心「匯入」多一份，按「現在檢查」顯示「沒有新的」 |
| 自動檢查 | 把其中一份改成「每天」，隔天早上看 | 「上次檢查」是凌晨，沒有重複加 |
| 每月一門課 | 「銅章會議」那一份按「現在檢查」 | 新的影片放進同系列當月那一門；沒有就多開一門 |
| 乾淨世界清單 | 貼一個頻道裡的播放清單網址 | 讀得到名稱和每一支；有觀看限制的變成連結 |
| 雲端資料夾 | 貼一個「知道連結的人都可以看」的資料夾，按「改成把裡面的檔案一個一個加進來」 | 每個檔案一筆，圖示對（簡報、PDF、文件）；沒公開的會說「要先開公開」 |
| 從自己的雲端硬碟挑 | 電腦和 iPhone 各試一次：新增教材 › 雲端硬碟 › 登入 › 選兩個檔（一個 PDF、一個 Google 簡報） | 傳上去、變成 PDF 和 PPTX 兩筆教材；按取消不會出現錯誤 |
| 網頁檔案 | 管理中心「匯入」› 新增 › 貼希望工場年報那一頁 | 列出每一個檔案，名稱對 |
| 重複的影片 | 管理中心「重複的影片」› 現在找一次；挑一對按「留左邊」再按復原，再按一次「留左邊」等 15 分鐘 | 復原後兩邊都在；15 分鐘後右邊的讚、留言、分享網址都到左邊 |
| 開場短影音（一定要用真的手機測） | 管理中心 › 前台長相 › 開場短影音：① iPhone 從相簿選一支自己拍的影片 ② 安卓選一支 ③ 電腦 Chrome 選一支一小時以上的 MP4；各拖一次、隨機一次、發布 | 不用等整支讀完就看得到畫面；大約一分鐘內傳完；大卡多一支、試播有聲音、直式的沒有躺下來；登出後重新打開網站，第一支就是它，馬上動 |
| 開場短影音的聲音 | iPhone 用「空間音訊」拍的影片 | 有聲音；放不進去時會先問要不要放沒聲音的 |

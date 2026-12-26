# 幫手 2（看）的進度筆記

給接手的人：先看「做到哪」，再看「決定過什麼」。規則正本仍是 `docs/rules/reels-home.md`、`reels-recommend.md`、`member-central.md`（引導頁）。

## 做到哪
- [x] 短影音舞台 `apps/app/stage/`（不用 React）：畫面 `view/`、行為 `run/`、示範 `demo/`、花園引導頁 `guide/`。
- [x] 伺服器先畫的殼 `apps/learn/src/shell/`：短影音頁、其他頁的外框、引導頁、升級中、沒網路。
- [x] 離線程式 `apps/app/sw/`：再打開馬上有畫面、沒網路用存好的、推播、換人清乾淨。
- [x] App 接手 `apps/app/src/features/reels/`：`host.web.tsx`（告訴舞台擺哪裡、播不播、按了做什麼）、`open-stage.web.ts`（先開在別的分頁時先準備）、`open-reel.web.ts`（App 裡點分享連結）。手機 App 版 `host.tsx` 只留接口，沒有在手機上跑過。
- [x] `reels` 伺服器（推薦、三個分頁、穿插、開場短影音、行為紀錄、成效）和搬資料 `tools/move/domains/reels.mjs`。
- [x] `play` 伺服器（課程頁、播放資料、學習時數、字幕、點閱）。
- [x] 課程頁 `apps/app/src/features/play/course-page.tsx`、全站唯一的播放器 `features/play/player/`（課程頁那一格、小圓球、小視窗、全螢幕、鎖定畫面）。
- [x] `social`：讚、留言、分享的伺服器和畫面（`features/social/`）。
- [x] 在 App 裡看檔案 `features/files/view.ts` 的 `viewFile()`：PDF、簡報、Word、Excel、圖片、文字，全站共用。
- [x] 短影音第一頁瘦身（壓縮後 60 KB 內、伺服器 300 毫秒內）。
- [x] 搬資料 `tools/move/domains/{watch,reels}.mjs`：打碼資料整套試搬，對不上 0、沒有沒人認領的表和設定。
- [x] 短影音設定頁、字幕設定頁、聽課模式（可以存到手機離線聽）、看過的檔案離線看、影片裡找一句話。
- [x] 量速度整頁（`tools/speed/run.mjs` 目前量舞台示範站）、填 `09-速度.md`。

## iPhone 的 YouTube 為什麼會卡在瓢蟲（2026-12-26，在 iOS 27.3 模擬器上量到的）
杜杜龍：「只要我把它關掉這個應用，過一陣子才打開的話，它又會開始變得不正常了，就是一直卡住。尤其是第一次進入的第一個影片。」
- **原因**：iPhone 的瀏覽器收到「播放」以後，YouTube 常常只回報「準備中」（狀態 3 → −1 → 3），之後永遠不動，也不報錯。舊的看門狗把「準備中」當成還在下載，等 7 秒才重開，重開又一樣。舊做法關掉再打開 10 次卡 7 次；停一下再叫一次播放就會動，新做法 9 次都會動。
- **做法**（`packages/shared/src/watch/yt-poke.ts`，短影音、課程頁、頻道預覽、後台試看共用一份）：蘋果的瀏覽器才做；沒有真的動起來就送一次「暫停＋播放」，越催越慢（0.4 秒、0.55 秒……最多 12 次）；固定每 0.35 秒催一次的話，慢的手機快要動了又被停掉。真的動了（狀態 1）馬上停手，才不會一直打斷它。
- 自己送的「暫停」不可以當成「瀏覽器不准有聲音」（`poke.mine()`）。
- **閃一下黑**：剛擺上去或剛換片的 YouTube，瀏覽器會先把它畫在最上面 0.25～0.5 秒，不管上下順序。所以影片真的動了才顯示，在那之前是封面（`stage/run/player/curtain.ts`）。不可以用 `opacity: 0` 或 `visibility: hidden`，瀏覽器會當成看不見而不播；用 0.01。
- 放在背後超過 3 分鐘再回來，旁邊準備好的播放器可能已經被手機收掉，不沿用；超過 4 小時連正在看的也重開（`pool.forget`）。
- **模擬器的限制**：它說自己能播 VP9、AV1，其實不能，所以有些 YouTube 影片在模擬器裡用什麼方法都不會動，連 YouTube 自己的網站也一樣。這不是影片壞了，真的 iPhone 沒有這個問題；要測就挑有 H.264 的影片。
- 改這一塊之後一定要重測「把瀏覽器或主畫面 App 整個關掉再打開，只看第一支」，至少 8 次。

## 滑到下一支要馬上動（2026-12-27，在杜杜龍真的 iPad 上量的）
杜杜龍：「我要的標準是，改到能 youtube 可絲滑流暢的切換上下支影片才能OK。」這是上線的門檻。
- 量的方法：測試頁把每一次滑動、YouTube 回報的狀態、我們下的指令都記下來，看「手放開 → 真的在動」隔幾秒。全部用 YouTube 影片。
- **舊做法**：只先準備下一支，動了一下就停住、倒回起點。滑到它時 0.4、0.76、1.12、1.81、2.17 秒，剛好是「第幾次催才動」；滑得快還沒準備好的要 1～3 秒。
- **現在的做法**（`stage/run/player/{pool,near,yt}.ts`）：
  1. **不倒回起點**：只多播了不到 0.1 秒，倒回去卻要重新載。
  2. **先準備後面兩支**，一次只載一支；剛離開的那一支也留著，滑回來馬上接著看。
  3. **手指一開始滑，那一支就先在後面靜音動起來**（`pool.roll`），放開時已經在播；沒有換過去就再停住。
  4. 瓢蟲晚一點才出現（1 秒），一下子就好的只看到封面。
- YouTube 還沒回應以前不可以下指令，它自己會出錯（`isExternalMethodAvailable is not a function`）。

## 決定過什麼
- 一支播完自己換下一支（`ReelFeed.loops` 沒寫＝1；0＝一直重播），照杜杜龍 2026-12-22 第 26 項，和交辦寫的「無限重播」不同。
- 每次進來預設有聲音；自己按的靜音只在這一次有效。離開後預設停住，「離開後繼續播放聲音」打開才繼續。
- 第一支沒動之前不畫後面幾頁、不載 App：第一支才不會被搶網路。第一支要用自己主機的短片（YouTube 的播放程式太大，慢 4G 做不到 2 秒）。
- 影片的開頭只在非蘋果的瀏覽器由離線程式給；走網路的分段也要由離線程式重新包一次，不然瀏覽器會說「來源不一樣」把影片停掉。
- 離線程式不搶已經打開的頁（沒有 `clients.claim`），影片才不會播到一半斷。
- 引導頁只有標題「寰宇行動大學」和一顆「走進校園」（杜杜龍 2026-12-23 指定，和正式站一樣）。改字要重切字型，見 `guide/words.ts`。
- 開場短片給上傳的人的要求：faststart、每 1 秒一個關鍵畫面、封面 540 寬。

- 開場短影音預設 10 支：第一批 10 則全是自己主機的短片，看到第 5、6 支才去拿 YouTube 的。看過的記在 `hg_clip`（最近 12 支），對 10 支夠用。
- 一千支時的想法（杜杜龍 2026-12-26「先不要1000支，先測試10支就好」；**做之前先問他**）：
  - 整個資料夾一次放、關掉再打開接著放；`bump("reels")` 要隔一陣子才做一次，不要每放一支就做。
  - 後台清單只回每張大卡的數量，點進去才拿那一張的短片。
  - 看過的要記更多支：`hg_clip` 改記短代號，大約 40 支。
  - 已經是 H.264＋AAC、短邊 1080 以內、每秒 3 Mbps 以內的不要重壓，原樣放。

- 課程頁的影片固定在最上面、內容從下面捲過（杜杜龍看過的樣品），取代 2026-12-06「往下捲不縮小、不釘住」。
- 播放器的盒子永遠待在 App 最外層、自己對齊頁面留的那一格：YouTube 的外框一搬動就會重新載入，所以不可以搬進頁面裡。
- 學習時數：把影片切 100 格，真的播過才打勾；每 60 秒、暫停、離開時送；送不出去先留在手機，下次再送。
- 瀏覽器只准先靜音播時，整個畫面都是「點一下開聲音」，其他按鈕先不出來。
- 網頁版 `pointerEvents: "box-none"` 直接寫在 style 裡沒有作用，一律用 `@kit/theme` 的 `through`。
- 看 Word、簡報的程式跑在隔離的小框裡，拿不到登入資料；`/office/` 的檔頭要有 `access-control-allow-origin: *`（`apps/learn/src/shell/stored.ts`）。
- 短影音從哪一秒開始：照杜杜龍的永久規則「每天在中間換一段」，沒有用 AI 挑的秒數（`aiSec` 只給封面用）；用了每天都會是同一段。
- 影片還在換（滑動、自動換下一支）時按下去不算點，才不會讚到別支（`stage/run/gesture.ts`）。
- 短影音按「看完整版」：網址帶 `at=影片原始的秒數`，剛按過來的（`shell/go-on.ts`）才自動接著播；別人分享的網址不會自己出聲。
- 滑到 YouTube 時瀏覽器不准有聲音，它會停住而且不再回報：0.6 秒內沒動就改靜音接著播，提示「點一下開聲音」（原本會停 10 秒）。
- 量速度時安卓和 iPhone 的聲音規定不同（`tools/speed/measure.mjs` 的 `SOUND`）：安卓碰過網站就能有聲音；iPhone 每一支都要自己碰過。
- 存到手機的聲音放在 `hg-sound-1` 這一箱，登出、換人就清掉；伺服器說不能聽了也會刪。我們主機的影片要有附帶的聲音檔才存得了。

## 動到的共用檔案
`packages/shared/src/stage.ts`、`packages/devkit/src/http.ts`、`apps/learn/src/shell/index.ts`（接 `hasNext`）、`apps/app/src/shell/always.tsx`（其他分頁的程式先下載、`reels` 一行）、`apps/app/src/shell/bars.tsx`（斷線時下載不到不會壞）、`apps/app/src/shell/slots.ts`（`needNow`）、`short.tsx`、`search.ts`、`apps/app/package.json`、`.gitignore`；共用元件 `through`、`progress.tsx`（從最上面開始畫）、`course-card.tsx`（`who`、`going`）、`bottom-sheet`、`lightbox`、`screen`、佈景的 `route`、`player`。

## 怎麼測
- `node --no-warnings --test 'apps/app/stage/tests/*.test.ts' apps/learn/tests/shell.test.ts`
- 瀏覽器實測：`apps/app/stage/tests/live.mjs`（舞台）、`apps/app/stage/tests/app.mjs`（App 接手，要先打包）、`apps/app/sw/tests/live.mjs`（離線程式）
- 量速度：`node --no-warnings tools/speed/run.mjs`

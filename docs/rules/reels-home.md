# 首頁短影音（杜杜龍 2026-12-21）

首頁（底部主選單「首頁」）整個換成 IG Reels 式的直式短影音，取代原本的首頁（大標題、個人資訊卡、公告跑馬燈、繼續學習、推薦課程）。超派、至尊模式都一樣。

## 檔案
- 前端：`apps/mobile/src/features/reels/`
  - `reels-screen.tsx`：整個畫面（整頁吸附的 FlatList、上方透明工具列、右側按鈕、左下資訊、上拉面板）。
  - `reel-video.web.tsx`：網頁版播放器（YouTube 用官方 iframe postMessage 指令；Mux 用 hls.js／Safari 原生 HLS）。`reel-video.tsx`＝App 版，目前只顯示封面。
  - `reel-grids.tsx`：穿插的四格（為你推薦、本月課表與活動）。
  - `reel-track.ts`：行為紀錄（停留秒數、出現過、看完整版）。
  - `app/(tabs)/index.tsx` 只是入口。
- 後端：`apps/launch/src/core/reels.ts`（候選、推薦、片段、四格）、`routes/reels.ts`（網址）、`contract/reels.ts`（資料格式與設定）。
- 資料表（migration `0315_reels_home.sql`）：`lesson_likes`（教材按讚）、`reel_events`（短影音行為紀錄）。設定存在 `space_settings` 的 `k='reels'`。
- 後台：設定 › 全站設定 › 推薦演算法 › 「首頁短影音設定」（`app/admin/reels-settings.tsx`，`PERM_PAGES` 的 `admin/reels-settings`）。

## 網址
- `GET /reels/feed?cursor=`：一批短影音（訪客也能看）。回 `items`、`cursor`（null＝這一輪推完）、`gridEvery`、`gridMode`。
- `GET /reels/item?id=教材&t=秒`：分享連結打開的那一支（同一堂、同一段），放在最前面。
- `POST /reels/event`：`{ events: [{ id, kind: impression|dwell|open, sec }] }`，訪客不記。
- `POST /reels/like`：`{ id, on? }`，要登入，按了就生效。
- `GET /reels/picks`：「為你推薦」四張。`GET /reels/edm-grid?center=`：「本月課表與活動」四張。
- `GET/PUT /admin/reels-settings`。

## 內容來源（永久規則）
- 只取四個專區的課程與教材：**寰宇課程、寰宇教育中心、安麗官方資源、安麗品牌館**（`inReelZones`：中心課程或 zone 為 hglobal／amway_material／amway_brand）。用查詢條件抓，**未來新增到這四區的內容自動包含**，不要改成寫死清單。
- 只放有影片的教材（`media_type` 為 youtube 或 mux）；**純聲音不顯示**；沒有影片的教材不放。
- 課程本身要已上架、沒勾「不在首頁顯示」、而且這個人看得到（照 `listCourses` 的誰可以瀏覽）。
- **獎銜不符、沒報名、沒權限的課程照樣顯示（宣傳用），但不提供試看**：只放封面＋原因（`lockText`）＋「報名看完整版」鈕。能不能試看＝`canWatch`（和課程播放同一個判斷）。訪客只能試看本來就人人可看的課。

## 播放規則（永久規則）
- 一次一支、佔滿畫面、黑底；**手勢往上滑＝下一支**（整頁吸附）。影片維持原始比例置中（`STAGE_VIDEO_FIT`）。
- 每支＝這堂影片「中間」隨機截一段，長度＝後台「每支截取幾秒」（預設 60）。**播完從頭再播、無限重播，不會自動換下一支**，超派與至尊都一樣，要自己滑。
- 片長不知道時（YouTube），片段的起點落在前 5 分鐘內；影片太短時前端自動把片段往前挪（`fitClip`）。
- **點畫面中間＝切換靜音，不是暫停**（影片繼續播）。第一支一定靜音開始（右上角有靜音圖示）；這次開著 App 期間打開過聲音，後面每一支都有聲音。瀏覽器擋下有聲音的自動播放時先靜音播。
- 只有畫面上這一支在播；**只先準備下一支**（Mux 播放網址），不先播放。
- **試看不算「學習中」**：短影音不回報播放進度，也不寫課程的開啟紀錄；只有按「看完整版」進課程頁後照一般規則記錄。
- App（iOS／Android 原生）版目前只顯示封面，按「看完整版」到課程頁播放；網頁版（含加到主畫面）才自動播放。

## 畫面
- 上方工具列：**透明背景、只留白色的圖示與文字**（左「短影音」、右靜音鈕＋「邀請」）。`TopBarButton` 有 `tone="white"` 給這種黑底用。預覽版的橘色工具列照舊在最上面。底部主選單照舊。
- 右側由上往下（間距緊密）：**讚**（和播放頁／Line雲端頻道同一款大拇指，白色，按過填滿）＋數字、**留言**＋數字（上拉面板＝這門課的留言板 `CommentBoard`，可以留言，留言進同一門課，標記目前這一堂）、**分享**（`ShareIcon` 依 iPhone／安卓換圖示；按下＝上方工具列「邀請」的同一個面板 `InvitePanel`，連結 `/?reel=教材&at=起點秒` 打開同一支、同一段；**首頁網址不可以用 `t` 參數**，那是「加入主畫面」的登入通行證）、**加到我的清單**（`ListIcon`，`AddToListSheet`，目標＝這一堂教材）。IG 的轉發、≡ 鈕不做。
- 左下：課程封面圓圖＋系列名稱（沒有系列＝課程名稱）＋課程名稱＋「訂閱／已訂閱」鈕；下面一行教材名稱＋說明（一行，點了上拉看完整說明、日期與留言板）；「看完整版」鈕＝到課程頁那一堂（`/course/課程?lesson=教材`）。
- 訂閱：有系列＝訂閱系列（`/series-subscription`），沒有＝訂閱課程（`/course-subscription`）；按了就生效、不確認。新課程上架的通知沿用 `notifyNewCourse`（只通知一次）。
- 再按一次底部「首頁」＝回到第一支、重新推薦。

## 推薦與「永遠滑不完」
- 排序沿用 Line雲端頻道的推薦演算法（`core/space.ts` 的 `rankFeed`）：讚、停留秒數、看完整版算興趣；同一個系列不連續太多支；最近看過（impression）的排到最後。權重在後台「首頁短影音設定」改。
- **同一輪每一堂只出現一次**；這一輪全部出現過就自動開新的一輪（換一段不同的片段），所以可以一直滑下去。

## 穿插的四格
- 每 `gridEvery` 支（預設 8，0＝不穿插）插一整頁四格，`gridMode`：1 輪流、2 隨機、3 只放為你推薦、4 只放課表與 EDM。
- **為你推薦**：系列、課程、別人公開的我的最愛清單（至少 3 項）各挑；系列與課程有「訂閱」鈕；清單沒有訂閱機制，按鈕＝「打開看」。
- **本月課表與活動**：當月中心課表（自己的中心優先，沒有就隨機一個有本月課表的中心）＋隨機 EDM（上個月起、已過或還沒過期的都可以）湊滿四張，點了用 `EdmLightbox` 放大、可左右滑。

## 拿掉的東西（2026-12-21）
- 舊首頁：`HomeRail`、首頁公告跑馬燈 `Ticker`（`packages/ui` 已刪）、首頁安裝提醒卡（模式頁、通知設定頁仍有 `InstallCard`）、首頁個人資訊卡（「我」頁仍用 `SelfInfoCard`）。
- 至尊模式的首頁（`ElderSearch mode="home"`：大麥克風、繼續上課、我的中心活動）；`ModeProfile.home` 欄位已刪。至尊的「搜尋」分頁仍是大搜尋框＋大麥克風。
- 「APP 數值設定」的首頁推薦規則與輪播秒數（`homeLeftSec`、`homeRightSec`、`homePauseSec`、`tickerSec`、`tickerPauseSec`、`rec`）。
- 寰宇 logo＋標題動畫 `BrandTitle` 搬到設定頁最上方（登入後顯示；沒登入時登入面板裡本來就有）。

# 杜杜龍規則：Line雲端頻道（Line雲端頻道動態牆＋推薦演算法）

## 功能（杜杜龍 2026-12-21）
- 課程首頁多一條色帶「Line雲端頻道」（`courses-view.tsx` 的 `SpaceZoneBand`，色帶順序代碼 `space`，可以和其他色帶一起排序），數量＝看的人看得到的 Line雲端頻道內容數（`GET /space/count`）；點了到 `/space`（`app/space.tsx` → `features/space/space-screen.tsx`）。
- **內容只限「Line雲端頻道」**：會員自己傳進雲頻道的檔案（`locker_items` 裡 `owner_sub != 'fm-library'`，檔案總管的素材不列）。另外排掉：聊天檔案資料夾、還在等主人選「誰看得到」的、看的人依 `canSeeRow` 看不到的、所在資料夾走不進去的（`reachableFolderIds`）。別人的「私密」一律不列；訪客只看得到「所有人」等級。
- **版面照 YouTube 手機版首頁的主要內容區**（上方工具列與底部主選單沿用 App 自己的，標題「Line雲端頻道」）。**第二版（杜杜龍 2026-12-21 看預覽版後改）**：
  - **只有一條動態牆**：上方左右滑的分類標籤整列移除（全部／影片／照片／連結／文件／我按讚的／我收藏的都沒有了）。
  - **全站所有會員分享的內容都出現，不需要訂閱**（後端本來就沒有依訂閱過濾，只依每筆的瀏覽權限 `canSeeRow`＋資料夾走不走得進去；看不到的不出現）。
  - 一則一張全寬卡片：16:9 縮圖（右下角影片長度）；網頁版畫面上第一則看得到的影片自動靜音播放（上傳的 mp4 用 `<video>`；**YouTube 連結用課程播放頁同一個 `YouTubePlayer`（`muted`＋`fill`），後端帶 `youtubeId`**，杜杜龍 2026-12-21；離開畫面就拿掉元件＝停止）（右上角靜音切換；比例照 `STAGE_VIDEO_FIT`）。手機 App 版只顯示縮圖、不自動播放。
  - 縮圖下：標題最多 2 行；下一行左邊上傳者頭像＝**和檔案分享頁名片同一個頭像模組 `SharerAvatar`**（`features/people/person-card.tsx`；頭像庫多張時每秒輪換、沒有才用註冊頭像，右下角年資等級泡泡，加入日期由後端 `ownerJoin` 帶），名字、「▷觀看數 · 幾天前」，點了到他的個人頁。
  - 右邊一排按鈕（**左右間距緊密**，gap 2）：①**讚**＝檔案頁同一個按讚膠囊 `LikePill`（大拇指＋讚數，和檔案頁同一個讚 `locker_item_likes`）；②**留言**（圖示＋留言數）：按了跳出上拉面板 `BottomSheet`，用 `CommentBoard readOnly` **只看留言、不能留言**（要留言點卡片進檔案頁）；③**加到我的清單**＝全站統一 `RowAddToList`（`kind: "locker"`，取代舊的「收藏」書籤）；④**分享**放最右邊（`ShareIcon`＋`shareLink`）。**⋮ 更多鈕與「不感興趣」整套功能已移除**（杜杜龍 2026-12-21：後端 `/space/hide`、演算法扣分、設定項都拿掉；`space_hides` 表留在資料庫但不再使用）。
  - **一列兩格（像 YouTube Shorts）**：每 4 張大卡後穿插一組，輪流 2 張、4 張（`space-screen.tsx` 的 `buildRows`，照伺服器順序取下一批卡片，不分類型）。直式 9:16 縮圖並排，**標題白字疊在縮圖內下方，底部漸層暗化**（`SpaceGrid`）。還沒到底時湊不滿的一組先不畫，已畫出來的列不會因為載入更多而變動。
  - **縮圖和單一檔案頁的預覽同一個來源**（`core/space.ts` 的 `spaceThumb`）：自己的縮圖（影片截圖、簡報／文件雲端畫好的第一頁封面、連結抓到的 og 圖）＞照片本身＞**YouTube 連結用 YouTube 縮圖**（`youtubeThumbUrl`，檔案頁也是這樣顯示）＞連結附的縮圖；實在沒有才用 `ThumbFallback`。前端顯示前一律 `resolveUrl`（App 版不能用相對網址）。
  - 往下捲自動載入更多，**一路到全站內容都顯示完**；下拉重新整理（網頁用全站下拉重新整理、App 用 `RefreshControl`）。點卡片到既有的檔案頁 `/f/編號`。
  - 讚、加清單按了就生效，不再確認（App 最高原則）；訪客按讚提示「登入後才能使用」，加清單會先帶去登入。

## 行為紀錄（`features/space/space-track.ts`）
- 卡片有一半以上出現在畫面上開始計時，離開時記 `dwell`（停留秒數，自動播放的時間也算在內）；停留 ≥1 秒另記一次 `impression`（出現過）；點開檔案頁記 `open`。
- 先存在記憶體，每 10 秒、離開頁面、App 切到背景時一次送出（`POST /space/event`，一次最多 100 筆）。**訪客不記錄**。
- 按讚由自己的網址順便記一筆（like、unlike）。「加到我的清單」不另記，演算法直接讀 `my_list_items`（kind＝locker）。

## 推薦演算法（`apps/launch/src/core/space.ts`，可測試的純函式：`signalsFrom`、`interestOf`、`scoreOf`、`rankFeed`）
1. **興趣以「特徵」計**：上傳者（`o:會員`）、標籤（`b:` file_brands 的 brand_id）、類型（`k:` image／video／link／file；**YouTube 連結算 video**，`spaceKind`）。
2. **訊號**：按讚 +按讚加分、加到我的清單 +加清單加分（`wSave`，讀 `my_list_items`）、打開 +看得久加分（滿分）、停留 ≥ 有興趣秒數 → +看得久加分×min(秒數÷看滿秒數, 1)、停留 < 直接滑過秒數 → −滑過扣分。每個訊號依發生時間做半衰期衰減，加到那則內容的每一個特徵上。
3. **項目分數**＝Σ特徵興趣 × 個人興趣比重 ＋ 新鮮度（0.5^(上傳天數÷新內容半衰期)）× 新內容加分 ＋ log(1＋全站讚數＋觀看數) × 熱門加分。新會員沒有紀錄＝只看新鮮度＋熱門度。
4. **排順序**：分數高的在前（再加「少見類型加分」＝log(全部則數÷這類則數)×`wKindMix`，數量少的簡報、連結才不會被大量照片蓋過）；每一個位置有「隨機推薦比例」的機率改挑隨機一則；同一位上傳者最多連續 K 則；**同一種類型最多連續 `maxSameKind` 則（類型多樣性）**；最近 N 小時出現過的排到最後面（不是刪掉，內容少時才不會整頁空白）。
5. **翻頁不重複、可以一路翻到底**：游標＝「亂數種子.這一輪開始的時間.位置」，翻頁時只用這一輪開始以前的行為紀錄、同一個種子，**也只排這一輪開始以前上傳的內容**（之後上傳的要下拉重新整理才會看到），所以順序不變。**不再有「只取最新 1500 則」的上限**，全站看得到的內容全部拿來排。
   - 為什麼第一版幾乎只看到照片和影片（2026-12-21 查）：正式站雲頻道約 480 則裡照片佔 76%、影片 10%，簡報／文件只有 10 則而且都是「我的團隊」等級、沒有縮圖；舊排序沒有類型多樣性，照片又被收進照片架。修法：類型多樣性＋少見類型加分、拿掉照片架、預設權限改公開（見 line-locker.md）。
   - LINE 收到的檔案當下就存成公開（不再等主人選），所以收到就會出現在動態牆。
6. 「我按讚的」「我收藏的」分類已移除（2026-12-21）。

## 設定項（後台「設定 › 全站設定 › Line雲端頻道演算法」`app/admin/space-settings.tsx`；存在 `space_settings` 表 k='settings' 的 JSON，沒有就用預設值）
| 代碼 | 名稱 | 預設 |
|---|---|---|
| wLike | 按讚加分 | 3 |
| wSave | 加到我的清單加分（原「收藏加分」） | 4 |
| wDwell | 看得久加分 | 2 |
| dwellSec | 停留多少秒才算有興趣 | 5 秒 |
| fullSec | 看滿多少秒算最有興趣 | 30 秒 |
| skipSec | 少於幾秒算直接滑過 | 1.5 秒 |
| wSkip | 直接滑過扣分 | 0.5 |
| halfLifeDays | 興趣幾天後減半 | 30 天 |
| wPersonal | 個人興趣的比重 | 1 倍 |
| wFresh | 新內容加分 | 3 |
| freshHalfDays | 新內容幾天後減半 | 7 天 |
| wPop | 熱門加分 | 0.5 倍 |
| explorePct | 隨機推薦的比例 | 10% |
| seenHours | 看過的幾小時內不重複 | 24 小時 |
| maxSameOwner | 同一位上傳者最多連續幾則 | 2 則 |
| maxSameKind | 同一種類型最多連續幾則 | 2 則 |
| wKindMix | 少見類型加分 | 1 倍 |
| pageSize | 每次載入幾則 | 12 則 |
- 名稱、說明、範圍唯一一份在 `apps/launch/src/contract/space.ts` 的 `SPACE_SETTING_DEFS`（設定頁照它畫，`cleanSpaceSettings` 照它把超出範圍的拉回）。整頁一個儲存鈕（`SettingsFooter`＋`useUnsavedPrompt`）。
- 權限：超級管理員；功能權限模組登記為 `admin/space-settings`（開放型，`PERM_PAGES`），可以開放給其他身分。

## 資料表（migration `0314_same_space.sql`）
- `space_events(id, sub, item_id, kind, sec, at)`、`space_settings(k, v)`。`space_saves`、`space_hides` 表還在但已不使用（收藏改成加到我的清單，2026-12-21）。
- 按讚**沒有另建 space_likes**，沿用 `locker_item_likes`（和檔案頁同一個讚、數字一致）。

## 網址（`apps/launch/src/routes/space.ts`）
- `GET /space/feed?cursor=`：卡片（id、標題、縮圖網址、可播放的影片網址、長度、上傳者名字、頭像、加入日期 `ownerJoin`、觀看數、讚數、我有沒有按讚、留言數 `comments`、上傳時間、kind）＋下一頁游標＋總數。縮圖照 `spaceThumb`、影片網址用 `toItem` 產生（不另外簽）。
- `GET /space/count`：看得到幾則（色帶數量）。
- `POST /space/event`：`{ events: [{ id, kind: impression|dwell|open, sec }] }`。
- `POST /space/like`：`{ id, on? }`，要登入、要看得到那一則。`/space/save`、`/space/hide` 已移除。
- `GET`／`PUT /admin/space-settings`：演算法設定。

- **首頁短影音共用這套推薦演算法**（2026-12-21）：`core/reels.ts` 呼叫同一個 `rankFeed`／`signalsFrom`／`interestOf`，權重另存在 `space_settings` 的 `k='reels'`（後台「首頁短影音設定」），改這裡的演算法時兩邊都會變，見 reels-home.md。
- **改名「Line雲端頻道」（杜杜龍 2026-12-21）**：原本的「LINE雲頻道」（「我」頁個人頻道）和「同頻空間」（課程首頁動態牆）統一叫「Line雲端頻道」；程式內部代碼（space、locker）不變。

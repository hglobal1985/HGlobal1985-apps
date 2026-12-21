# 杜杜龍規則：同頻空間（LINE 雲頻道動態牆＋推薦演算法）

## 功能（杜杜龍 2026-12-21）
- 課程首頁多一條色帶「同頻空間」（`courses-view.tsx` 的 `SpaceZoneBand`，色帶順序代碼 `space`，可以和其他色帶一起排序），數量＝看的人看得到的 LINE 雲頻道內容數（`GET /space/count`）；點了到 `/space`（`app/space.tsx` → `features/space/space-screen.tsx`）。
- **內容只限「LINE 雲頻道」**：會員自己傳進雲頻道的檔案（`locker_items` 裡 `owner_sub != 'fm-library'`，檔案總管的素材不列）。另外排掉：聊天檔案資料夾、還在等主人選「誰看得到」的、看的人依 `canSeeRow` 看不到的、所在資料夾走不進去的（`reachableFolderIds`）。別人的「私密」一律不列；訪客只看得到「所有人」等級。
- **版面照 YouTube 手機版首頁的主要內容區**（上方工具列與底部主選單沿用 App 自己的，標題「同頻空間」）：
  - 上方一排可左右滑的膠囊分類：全部、影片（含 YouTube 連結）、照片、連結、文件、我按讚的、我收藏的。
  - 一則一張全寬卡片：16:9 縮圖（右下角影片長度）；網頁版畫面上第一則看得到的雲端影片自動靜音播放（`<video muted autoPlay playsInline loop>`，右上角靜音切換；比例照 `STAGE_VIDEO_FIT`）。**手機 App 版目前只顯示縮圖、不自動播放**；YouTube 連結也只顯示縮圖。
  - 縮圖下：標題最多 2 行；下一行左邊上傳者頭像（沒有就用名字第一個字的圓形）＋名字＋「▷觀看數 · 幾天前」，點了到他的個人頁；右邊四個圖示鈕：讚（實心＝已按，和檔案頁是同一個讚 `locker_item_likes`）、留言（到檔案頁的留言分頁）、收藏、更多（上拉面板：分享、不感興趣）。
  - 每 6 張卡片插一個 2×2 照片架（照片類先收起來放進架子；照片分頁、我按讚的、我收藏的不用架子；到底時剩下的照片照一般卡片顯示）。
  - 往下捲自動載入更多；下拉重新整理（網頁用全站下拉重新整理、App 用 `RefreshControl`）。點卡片到既有的檔案頁 `/f/編號`（檔案頁本身沒改）。
  - 讚、收藏、不感興趣按了就生效，不再確認（App 最高原則）；訪客按了只提示「登入後才能使用」。

## 行為紀錄（`features/space/space-track.ts`）
- 卡片有一半以上出現在畫面上開始計時，離開時記 `dwell`（停留秒數，自動播放的時間也算在內）；停留 ≥1 秒另記一次 `impression`（出現過）；點開檔案頁記 `open`。
- 先存在記憶體，每 10 秒、離開頁面、App 切到背景時一次送出（`POST /space/event`，一次最多 100 筆）。**訪客不記錄**。
- 按讚／收藏／不感興趣由各自的網址順便記一筆（like、unlike、save、unsave、hide）。

## 推薦演算法（`apps/launch/src/core/space.ts`，可測試的純函式：`signalsFrom`、`interestOf`、`scoreOf`、`rankFeed`）
1. **興趣以「特徵」計**：上傳者（`o:會員`）、標籤（`b:` file_brands 的 brand_id）、類型（`k:` image／video／link／file）。
2. **訊號**：按讚 +按讚加分、收藏 +收藏加分、打開 +看得久加分（滿分）、停留 ≥ 有興趣秒數 → +看得久加分×min(秒數÷看滿秒數, 1)、停留 < 直接滑過秒數 → −滑過扣分、不感興趣 → −不感興趣扣分。每個訊號依發生時間做半衰期衰減，加到那則內容的每一個特徵上。
3. **項目分數**＝Σ特徵興趣 × 個人興趣比重 ＋ 新鮮度（0.5^(上傳天數÷新內容半衰期)）× 新內容加分 ＋ log(1＋全站讚數＋觀看數) × 熱門加分。新會員沒有紀錄＝只看新鮮度＋熱門度。
4. **排順序**：分數高的在前；每一個位置有「隨機推薦比例」的機率改挑隨機一則；同一位上傳者最多連續 K 則；不感興趣的不出現；最近 N 小時出現過的排到最後面（不是刪掉，內容少時才不會整頁空白）。
5. **翻頁不重複**：游標＝「亂數種子.這一輪開始的時間.位置」，翻頁時只用這一輪開始以前的行為紀錄、同一個種子，所以順序不變。一輪最多拿最新 1500 則來排。
6. 「我按讚的」「我收藏的」照按讚／收藏時間由新到舊，不排序。

## 設定項（後台「設定 › 全站設定 › 同頻空間演算法」`app/admin/space-settings.tsx`；存在 `space_settings` 表 k='settings' 的 JSON，沒有就用預設值）
| 代碼 | 名稱 | 預設 |
|---|---|---|
| wLike | 按讚加分 | 3 |
| wSave | 收藏加分 | 4 |
| wDwell | 看得久加分 | 2 |
| dwellSec | 停留多少秒才算有興趣 | 5 秒 |
| fullSec | 看滿多少秒算最有興趣 | 30 秒 |
| skipSec | 少於幾秒算直接滑過 | 1.5 秒 |
| wSkip | 直接滑過扣分 | 0.5 |
| wHide | 按「不感興趣」扣分 | 6 |
| halfLifeDays | 興趣幾天後減半 | 30 天 |
| wPersonal | 個人興趣的比重 | 1 倍 |
| wFresh | 新內容加分 | 3 |
| freshHalfDays | 新內容幾天後減半 | 7 天 |
| wPop | 熱門加分 | 0.5 倍 |
| explorePct | 隨機推薦的比例 | 10% |
| seenHours | 看過的幾小時內不重複 | 24 小時 |
| maxSameOwner | 同一位上傳者最多連續幾則 | 2 則 |
| pageSize | 每次載入幾則 | 12 則 |
- 名稱、說明、範圍唯一一份在 `apps/launch/src/contract/space.ts` 的 `SPACE_SETTING_DEFS`（設定頁照它畫，`cleanSpaceSettings` 照它把超出範圍的拉回）。整頁一個儲存鈕（`SettingsFooter`＋`useUnsavedPrompt`）。
- 權限：超級管理員；功能權限模組登記為 `admin/space-settings`（開放型，`PERM_PAGES`），可以開放給其他身分。

## 資料表（migration `0314_same_space.sql`）
- `space_events(id, sub, item_id, kind, sec, at)`、`space_saves(sub, item_id, at)`、`space_hides(sub, item_id, at)`、`space_settings(k, v)`。
- 按讚**沒有另建 space_likes**，沿用 `locker_item_likes`（和檔案頁同一個讚、數字一致）。

## 網址（`apps/launch/src/routes/space.ts`）
- `GET /space/feed?tab=all|video|image|link|file|liked|saved&cursor=`：卡片（id、標題、縮圖網址、可播放的影片網址、長度、上傳者名字與頭像、觀看數、讚數、我有沒有按讚／收藏、上傳時間、kind）＋下一頁游標＋總數。縮圖與影片網址用 `toItem` 產生（不另外簽）。
- `GET /space/count`：看得到幾則（色帶數量）。
- `POST /space/event`：`{ events: [{ id, kind: impression|dwell|open, sec }] }`。
- `POST /space/like`、`/space/save`、`/space/hide`：`{ id, on? }`，要登入、要看得到那一則。
- `GET`／`PUT /admin/space-settings`：演算法設定。

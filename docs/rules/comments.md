# 課程留言板（杜杜龍 2026-12-10 升級）

杜杜龍 2026-12-10 指示：留言板可以用 @ 標記資料庫裡的分享者（被標記的人收到通知）、可以回覆別人的留言、版面要窄、上下緊密；每則留言顯示頭像＋獎銜＋中心；可以編輯、刪除自己的留言；中心卡的管理員可以刪除自己中心的留言。課程封面要有「留言 icon＋留言數」，點了跳到下方留言區。

## 資料（migration 0198）
- `course_comments` 加三欄：`parent_id`（回覆哪一則）、`edited_at`（最後編輯時間）、`mentions`（標記到的分享者名字，JSON 陣列）。
- **回覆只有一層**：回覆「回覆」時，後端把它掛在同一則主留言底下（`parent_id`＝主留言），前端在輸入框先帶好「@對方名字 」。
- 刪除主留言時，底下的回覆一起刪除（`DELETE … WHERE id = ? OR parent_id = ?`）；刪除前的確認訊息會說明這點。

## 後端（`apps/launch/src/core/comments.ts`、`routes/courses.ts`、`core/keywords.ts` 的 `listComments`）
- `GET /courses/:id/comments`：每則多帶 `parentId`、`editedAt`、`mentions`、`authorAvatar`、`authorRank`、`authorCenter`、`canEdit`、`canDelete`。
- `POST /courses/:id/comments {body, parentId?}`：新增留言或回覆。
- `PATCH /comments/:id {body}`：只有本人可以編輯；重新比對標記，**只通知新加的標記**（舊的已通知過）。
- `DELETE /comments/:id`：本人、**這門課主辦中心的中心卡管理員**（同中心的會長、音控，或可修改別人課程的小編，`canModerateCourse`）、超級管理員可以刪除。
- `GET /comments/mention-hints?q=`：@ 標記選單（資料庫裡的分享者名字，已綁定會員的排前面）。
- **@ 標記的比對**（`findMentions`）：每個「@」（半形、全形都算）後面接的、資料庫裡最長的分享者名字（課程的分享者＋`sharer_links` 已綁定的分享者）。
- **通知**（`commentNotices`，種類 `comment`「留言回覆與標記」）：
  - 被 @ 標記、而且已經和會員綁定的分享者（沒綁定的分享者收不到，因為不知道是哪位會員）。
  - 被回覆的那則留言的作者。
  - 同一個人只通知一次、不通知自己。連結＝`/comments/課程編號?focus=留言編號`（完整留言頁，那一則淡綠底強調並捲到畫面中間）。
- **頭像**＝本站記的最新頭像（`member_profiles`），自己用登入資料（剛換的頭像馬上看得到）；**獎銜、中心**向中央會員系統整批讀，**只放記憶體快取、不存資料庫**（遵守「其餘 Amway 資料不得保存」）；讀不到就不顯示，留言照樣出現。
- 測試：`apps/launch/tests/comments.test.ts`。

## 畫面（`apps/mobile/src/features/comments/comment-board.tsx`）
- 課程頁最下面顯示最新 5 則主留言（含底下的回覆），超過就有「看全部 N 則留言」進完整頁 `/comments/[courseId]`。
- 排序：主留言新的在上；回覆舊的在上（照對話順序）。
- 緊密排版：頭像 32（回覆 26）、名字粗體＋「（我）」、同一列小字「獎銜・中心」；內容超過 4 行或 90 字先收起，按「…展開」看全部。
- 下面一列小字：時間（剛剛／N 分鐘前／N 小時前／月/日）、「已編輯」、回覆、編輯、刪除（紅字）、「⋯」（檢舉、封鎖此人；管理員多「隱藏／取消隱藏」）。
- 內容裡被標記的「@名字」綠色粗體，點了開那位分享者的個人頁。
- 輸入框：最多 500 字、自動長高；打「@」加字會跳出分享者名字膠囊，點一下填入。
- 回覆框直接出現在那串留言下面；已經有沒送出的回覆時，要開另一則回覆會先詢問。
- **有沒送出的文字時離開頁面（含瀏覽器上一頁、手機返回）會詢問**（`useUnsavedPrompt`）。
- 編輯用 `EditSheet`（「編輯留言」，取消在左、儲存在右）；刪除用底部確認面板（`confirmAsk`）。
- 至尊模式照舊不顯示留言板（`elder-mode.md`）。

## 課程封面的留言數（`features/courses/cover-stats.tsx` 的 `CommentChip`）
- 課程與教材清單頁的封面（`EdmStage`）右下角，在「N 點閱」左邊多一顆「留言 icon＋留言數」膠囊（同樣半透明樣式）；點一下平滑捲到下方留言區（`scrollToComments()`，留言區的錨點 `COMMENTS_ANCHOR`）。
- 留言數由留言板讀到後回報（`CommentBoard` 的 `onCount`）；編輯模式不顯示。
- 新增任何有留言板的頁面，要放留言數就用 `EdmStage` 的 `comments` 參數，不要另做。

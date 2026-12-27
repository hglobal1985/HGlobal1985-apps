-- 首頁短影音：訪客也可以按讚（杜杜龍 2026-12-22）。和 Line儲存櫃的訪客讚同一個做法：只累計人數，不記是誰、不記裝置；
-- 「我按過了」只記在訪客自己的瀏覽器（reels.guestLike.教材編號）。顯示的讚數＝lesson_likes（會員）＋這裡的 n（訪客）。
CREATE TABLE IF NOT EXISTS lesson_guest_likes (
  lesson_id TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
);

-- Line儲存櫃搜尋（杜杜龍 2026-12-12）：
-- ① 文字檔的內容另存一份在資料庫（最多 2 萬字），搜尋時可以找到文字內容；
-- ② 每位會員記住自己的搜尋範圍（''／own＝只搜這個儲存櫃；all＝全網站看得到的儲存櫃），所有裝置同步。
ALTER TABLE locker_items ADD COLUMN body TEXT NOT NULL DEFAULT '';
ALTER TABLE member_prefs ADD COLUMN locker_scope TEXT NOT NULL DEFAULT '';

-- Line儲存櫃網址統一成「/國碼＋會員編號/LINE」（杜杜龍 2026-12-12）：第一次使用要先確認（或填寫）會員編號，這裡只記「確認過了沒」，不存編號。
ALTER TABLE lockers ADD COLUMN code_ok INTEGER NOT NULL DEFAULT 0;

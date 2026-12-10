-- 留言板全面開放訪客（杜杜龍 2026-12-10「全站頁面的留言板全開放，訪客也可以留言，不需審查」）：
-- 訪客的 member_sub＝「guest:瀏覽器記住的訪客編號」（可以編輯、刪除自己的留言）；
-- net_hash＝訪客留言時的網路雜湊（usage.ts 的 netHash，只存雜湊、不存 IP），用來限制同一個網路的留言頻率防洗版。
ALTER TABLE course_comments ADD COLUMN net_hash TEXT;
CREATE INDEX idx_course_comments_net ON course_comments(net_hash, created_at);

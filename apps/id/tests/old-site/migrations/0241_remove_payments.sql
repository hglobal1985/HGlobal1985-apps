-- 全站取消收費、繳費、對帳（杜杜龍 2026-12-13）：報名一律免費；有填「原價」的課程報名後要等審核人員通過。
-- 1. 報名要不要經過審核，改記在 needs_review（以前用「金額大於 0」判斷）。舊資料：付費報名與沒有邀請碼的邀請制申請＝要審核。
ALTER TABLE orders ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0;
UPDATE orders SET needs_review = 1 WHERE total_twd > 0 OR join_method = 'invite_request';

-- 2. 審核人員規則（杜杜龍 2026-12-13）：依學員的「中心／會後會小組白金領導人／上手白金／上手鑽石」指定審核人員，可以多位。
--    value＝中心名稱或領導人名字（比對時不分大小寫、全半形、前後空白）；只存規則本身，學員的上手資料不存（每次即時向會員中心讀）。
CREATE TABLE IF NOT EXISTS reviewer_rules (
  kind TEXT NOT NULL CHECK (kind IN ('center', 'after_meeting_group', 'upline_platinum', 'upline_diamond')),
  value TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  member_name TEXT NOT NULL DEFAULT '',
  created_by_sub TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (kind, value, member_sub)
);
CREATE INDEX IF NOT EXISTS idx_reviewer_rules_sub ON reviewer_rules(member_sub);

-- 3. 舊的繳費紀錄全部刪除、不留存（杜杜龍 2026-12-13：之前都是測試亂按的）。
--    還在審核中的那筆付費報名直接開通（杜杜龍指定）。
INSERT OR IGNORE INTO enrollments (member_sub, course_id, source_order_id)
  SELECT o.member_sub, i.course_id, o.id FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.status = 'pending' AND o.total_twd > 0;
UPDATE orders SET status = 'opened', deferred = 0, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE status = 'pending' AND total_twd > 0;
DELETE FROM order_payments;
DELETE FROM review_group_pay;
UPDATE orders SET total_twd = 0, paid_twd = CASE WHEN paid_twd IS NULL THEN NULL ELSE 0 END, pay_method = CASE WHEN pay_method IS NULL THEN NULL ELSE 'free' END,
  pay_ref = '', collector_name = '', reconciled_at = NULL, reconciled_by_sub = NULL, remind_at = NULL, remind_count = 0;
UPDATE order_items SET price_twd = 0;
UPDATE order_events SET action = 'vip' WHERE action = 'paid';
UPDATE courses SET pay_note = '';
DELETE FROM notifications WHERE type = 'pay_remind' OR title LIKE '%繳費%' OR title LIKE '%對帳%' OR title LIKE '%收款%';

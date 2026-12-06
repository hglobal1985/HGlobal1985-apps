-- 通知重新規劃第 2 階段（杜杜龍 2026-12-06）：繳費方式、回報金額、收款人與對帳、未繳費提醒。
-- 1. 繳費方式設在審核群組（第 3 題），每個中心可各設一份（第 4 題 B：各中心窗口各自收款）；center_key = '' ＝全部中心共用的預設。
CREATE TABLE IF NOT EXISTS review_group_pay (
  group_id TEXT NOT NULL REFERENCES review_groups(id) ON DELETE CASCADE,
  center_key TEXT NOT NULL DEFAULT '',
  center_label TEXT NOT NULL DEFAULT '',
  bank TEXT NOT NULL DEFAULT '',
  account TEXT NOT NULL DEFAULT '',
  holder TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  updated_by_sub TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (group_id, center_key)
);
-- 2. 課程可另加繳費備註（例如「現場繳費請於報到時交給櫃台」）。
ALTER TABLE courses ADD COLUMN pay_note TEXT NOT NULL DEFAULT '';
-- 3. 學員回報繳費時填的金額。
ALTER TABLE order_payments ADD COLUMN amount_twd INTEGER;
-- 4. 收款人（對帳依收款人小計）、對帳狀態、未繳費提醒的最後時間與次數。
ALTER TABLE orders ADD COLUMN collector_name TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN reconciled_at TEXT;
ALTER TABLE orders ADD COLUMN reconciled_by_sub TEXT;
ALTER TABLE orders ADD COLUMN remind_at TEXT;
ALTER TABLE orders ADD COLUMN remind_count INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_orders_paid_at ON orders(paid_at);

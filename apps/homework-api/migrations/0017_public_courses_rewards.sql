-- 課程公開探索與加入密碼、實體獎勵（杜杜龍 2026-12-02）
-- 課程加入密碼（3～12 位純數字；空＝不能從清單加入，只能用加入連結）。已加入的人都看得到。
ALTER TABLE activities ADD COLUMN join_password TEXT;
-- 組別獎勵的排名方式：sum＝各組成員總分加總（預設，和原本小屋排行一致）、avg＝平均
ALTER TABLE activities ADD COLUMN group_reward_mode TEXT NOT NULL DEFAULT 'sum';
-- 作業項目的實體獎勵：獎金（元）、禮物名稱、貼紙名稱（空＝沒有）
ALTER TABLE items ADD COLUMN reward_cash INTEGER;
ALTER TABLE items ADD COLUMN reward_gift TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN reward_sticker TEXT NOT NULL DEFAULT '';
-- 組別獎勵：第幾名的組別（每位成員）得到什麼
CREATE TABLE group_rewards (
  activity_id TEXT NOT NULL,
  rank INTEGER NOT NULL,
  cash INTEGER,
  gift TEXT NOT NULL DEFAULT '',
  sticker TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (activity_id, rank)
);
-- 密碼輸入錯誤次數（暫時鎖定用）
CREATE TABLE join_attempts (
  activity_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  fails INTEGER NOT NULL DEFAULT 0,
  first_at INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (activity_id, member_id)
);

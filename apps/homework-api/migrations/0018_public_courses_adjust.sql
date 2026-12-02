-- 課程公開探索調整（杜杜龍 2026-12-02）：拿掉密碼輸入錯誤鎖定、拿掉組別排名方式選項（固定：整組分數＝成員平均）。
DROP TABLE IF EXISTS join_attempts;
ALTER TABLE activities DROP COLUMN group_reward_mode;

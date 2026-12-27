-- 要不要報名改成：有定價、指定邀請、打開邀請碼、手動設成一定要報名（杜杜龍 2026-12-27）。
ALTER TABLE courses ADD COLUMN enroll_on INTEGER NOT NULL DEFAULT 0; -- 1＝免費，但是一定要報名
ALTER TABLE courses ADD COLUMN code_on INTEGER;                      -- 1＝報名時可以輸入邀請碼；0＝關著；沒寫過＝照舊（指定邀請、而且有設碼的才有）
ALTER TABLE courses ADD COLUMN free_at TEXT;                         -- 最近一次改成免費是什麼時候（馬上又改回收費的，不算開放過）
ALTER TABLE courses ADD COLUMN free_to TEXT;                         -- 免費改成收費的那一天：那天以前加入的會員照樣直接看

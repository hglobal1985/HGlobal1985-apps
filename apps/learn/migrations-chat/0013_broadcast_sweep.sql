-- 收回群發要主動、立刻從每一位會員的聊天室刪掉（杜杜龍 2026-12-22：不可以等會員打開 App 才刪）。
-- sweep_left：還有幾頁對話沒清完（-1＝剛收回、還沒排進背景；0＝全部清完）。sweep_at：這一輪清理開始的時間（沒清完的由排程重做一輪）。
ALTER TABLE chat_broadcasts ADD COLUMN sweep_left INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_broadcasts ADD COLUMN sweep_at TEXT NOT NULL DEFAULT '';

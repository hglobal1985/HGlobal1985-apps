-- 鈴鐺那一頁永久移除（杜杜龍 2026-12-27），「通知頁切換分類」這個動作沒有了：靠它拿的徽章停用，已經拿到的人照樣留著。
UPDATE badges SET active = 0 WHERE kind = 'feature' AND target = 'notices_filter';

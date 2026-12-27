-- 我的清單頁改版（杜杜龍 2026-12-09）：副標題（編輯模式點頁面文字原地修改）、是否在最上方顯示「我的個人資訊卡」（預設顯示，和原本公開頁一樣）。
ALTER TABLE my_lists ADD COLUMN subtitle TEXT NOT NULL DEFAULT '';
ALTER TABLE my_lists ADD COLUMN show_card INTEGER NOT NULL DEFAULT 1;

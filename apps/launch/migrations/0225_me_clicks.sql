-- 「我」頁快捷按鈕依點擊次數自動排序（杜杜龍 2026-12-12）：各格子的點擊次數（JSON：{格子代碼: 次數}），所有裝置同步。
ALTER TABLE member_prefs ADD COLUMN me_clicks TEXT NOT NULL DEFAULT '';

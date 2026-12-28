-- 改存裁下來的原圖（杜杜龍 2026-12-28：「上傳後要原封不動的裁切直接使用，不可以變更和重新辨識」）。text 不再使用，img 是空的就當還沒上傳。
ALTER TABLE am_cards ADD COLUMN img TEXT;

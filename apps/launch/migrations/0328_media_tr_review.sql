-- 課程教材逐字稿由 Claude 二次校稿（杜杜龍 2026-12-22）。
-- raw_text／raw_segs＝沒有顯示的那一版（平常是原始聽稿；切回原始聽稿時兩版互換）；reviewed_at 空＝還沒校稿。
ALTER TABLE media_tr_parts ADD COLUMN raw_text TEXT NOT NULL DEFAULT '';
ALTER TABLE media_tr_parts ADD COLUMN raw_segs TEXT NOT NULL DEFAULT '';
ALTER TABLE media_tr_parts ADD COLUMN reviewed_at TEXT NOT NULL DEFAULT '';
-- 目前顯示哪一版：''＝校稿版、'raw'＝原始聽稿
ALTER TABLE media_tr ADD COLUMN review_view TEXT NOT NULL DEFAULT '';
-- 校稿花費（百萬分之一美元）、背景校稿的佔位時間、失敗次數
ALTER TABLE media_tr ADD COLUMN review_micro INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media_tr ADD COLUMN review_at TEXT NOT NULL DEFAULT '';
ALTER TABLE media_tr ADD COLUMN review_tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media_tr_usage ADD COLUMN review_micro INTEGER NOT NULL DEFAULT 0;

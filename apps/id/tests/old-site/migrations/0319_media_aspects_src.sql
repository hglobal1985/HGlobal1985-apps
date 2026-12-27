-- 短影音影片寬高比的來源（杜杜龍 2026-12-22 回報直式影片被錯切成方形）：
-- 舊的 YouTube 比例用 oEmbed 查（直式的一般影片會被當 16:9）；改用 YouTube Data API 後寫 src='api'，
-- src 是空的 YouTube 16:9 會重查一次。
ALTER TABLE media_aspects ADD COLUMN src TEXT;

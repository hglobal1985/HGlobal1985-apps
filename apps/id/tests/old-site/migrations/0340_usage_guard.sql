-- 用量保全（杜杜龍 2026-12-24）：YouTube「自動取得聲音」以前只在佇列裡叫一次，暫停時訊息會不見。
-- 改成先記在這一列：job＝wait 排隊中（排程會補叫）、run 已經開始做（不再補叫，避免重複付費）；空白＝舊資料。kicks＝補叫過幾次（有上限）。
ALTER TABLE yt_audio_progress ADD COLUMN by_sub TEXT NOT NULL DEFAULT '';
ALTER TABLE yt_audio_progress ADD COLUMN job TEXT NOT NULL DEFAULT '';
ALTER TABLE yt_audio_progress ADD COLUMN kicks INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_yt_audio_wait ON yt_audio_progress(at) WHERE job = 'wait';

-- YouTube 取得聲音：多款 API 接力（杜杜龍 2026-12-22）。每筆紀錄記下是哪一款 API，才能分開算各自的免費額度。之前的紀錄都是 youtube-mp36。
ALTER TABLE yt_audio_log ADD COLUMN provider TEXT NOT NULL DEFAULT 'mp36';
CREATE INDEX idx_yt_audio_log_provider ON yt_audio_log(provider, at);

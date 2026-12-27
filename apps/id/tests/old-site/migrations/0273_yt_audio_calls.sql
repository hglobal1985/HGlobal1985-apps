-- YouTube 取得聲音：每筆紀錄記下實際向對方呼叫了幾次（含問進度），後台才能算出這個月用了幾次（杜杜龍 2026-12-17，免費方案每月只有 100 次）。
ALTER TABLE yt_audio_log ADD COLUMN calls INTEGER NOT NULL DEFAULT 1;

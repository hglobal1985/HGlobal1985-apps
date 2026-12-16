-- 逐字稿的聲音來源（杜杜龍 2026-12-17）：YouTube 影片的檔案不在我們的系統，改由上傳者在手機上取出聲音、一段一段傳上來。
-- src：''＝直接用儲存櫃裡的影片／音檔；'upload'＝用上傳的聲音段。聲音段轉完文字就刪掉。
ALTER TABLE locker_transcripts ADD COLUMN src TEXT NOT NULL DEFAULT '';
CREATE TABLE locker_transcript_audio (
  item_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  seconds REAL NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, part)
);

-- YouTube 影片逐字稿：伺服器自動取得的整個聲音檔放在 src_key，各段只記位置（off、len），全部轉完才刪（杜杜龍 2026-12-17）。
ALTER TABLE locker_transcripts ADD COLUMN src_key TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_transcript_audio ADD COLUMN off INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locker_transcript_audio ADD COLUMN len INTEGER NOT NULL DEFAULT 0;

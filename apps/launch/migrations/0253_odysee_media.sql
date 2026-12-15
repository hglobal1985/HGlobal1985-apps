-- 教材影片來源多一種 Odysee（杜杜龍 2026-12-15：「新增教材的來源增加 odysee 影片匯入，跟 YouTube 一樣可以裁切」）。
-- lessons.media_type 的 CHECK 不能直接改，只能重建資料表（照 0004／0218 的做法，資料原樣搬過去、欄位順序不變）。
-- 重建時刪除舊表可能連帶刪掉 6 個子表（ON DELETE CASCADE）的資料，所以先整份備份、重建後補回（INSERT OR IGNORE：沒被刪的不重複）。
PRAGMA defer_foreign_keys = on;
CREATE TABLE bk_lesson_progress AS SELECT * FROM lesson_progress;
CREATE TABLE bk_lesson_attachments AS SELECT * FROM lesson_attachments;
CREATE TABLE bk_lesson_watch AS SELECT * FROM lesson_watch;
CREATE TABLE bk_lesson_transcripts AS SELECT * FROM lesson_transcripts;
CREATE TABLE bk_lesson_transcript_parts AS SELECT * FROM lesson_transcript_parts;
CREATE TABLE bk_lesson_extras AS SELECT * FROM lesson_extras;
CREATE TABLE lessons_new (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 0 CHECK (duration_minutes >= 0),
  media_type TEXT NOT NULL DEFAULT 'demo' CHECK (media_type IN ('demo', 'youtube', 'mux', 'audio', 'odysee')),
  media_ref TEXT,
  start_seconds INTEGER CHECK (start_seconds IS NULL OR start_seconds >= 0),
  end_seconds INTEGER CHECK (end_seconds IS NULL OR end_seconds > COALESCE(start_seconds, 0)), run_id TEXT REFERENCES course_runs(id) ON DELETE SET NULL, event_date TEXT, sharer TEXT NOT NULL DEFAULT '', sharer_rank TEXT NOT NULL DEFAULT '', sharer_title TEXT NOT NULL DEFAULT '', cover_key TEXT, poster_key TEXT, art_version INTEGER NOT NULL DEFAULT 1, auto_cover INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'chapter', is_full INTEGER NOT NULL DEFAULT 0, is_speaker INTEGER NOT NULL DEFAULT 0, is_summary INTEGER NOT NULL DEFAULT 0, brand_id TEXT, categories TEXT NOT NULL DEFAULT '', in_sheet INTEGER NOT NULL DEFAULT 1, yt_checked_at TEXT, link_block_id TEXT, extra_sharers TEXT NOT NULL DEFAULT '[]', photo_key TEXT, photo_crop TEXT, thumb_second INTEGER, open_new INTEGER, is_short INTEGER NOT NULL DEFAULT 0, short_manual INTEGER NOT NULL DEFAULT 0, brand_ids TEXT NOT NULL DEFAULT '', face_sharer TEXT NOT NULL DEFAULT '', is_lead INTEGER NOT NULL DEFAULT 0, frame_key TEXT, frame_src TEXT, full_mark INTEGER NOT NULL DEFAULT 0,
  UNIQUE (course_id, position)
);
INSERT INTO lessons_new SELECT * FROM lessons;
DROP TABLE lessons;
ALTER TABLE lessons_new RENAME TO lessons;
CREATE INDEX idx_lessons_media_ref ON lessons(media_ref);
CREATE TRIGGER lessons_kind_no_chapter_ai AFTER INSERT ON lessons WHEN NEW.kind = 'chapter' BEGIN UPDATE lessons SET kind = 'material' WHERE id = NEW.id; END;
CREATE TRIGGER lessons_kind_no_chapter_au AFTER UPDATE OF kind ON lessons WHEN NEW.kind = 'chapter' BEGIN UPDATE lessons SET kind = 'material' WHERE id = NEW.id; END;
INSERT OR IGNORE INTO lesson_progress SELECT * FROM bk_lesson_progress;
INSERT OR IGNORE INTO lesson_attachments SELECT * FROM bk_lesson_attachments;
INSERT OR IGNORE INTO lesson_watch SELECT * FROM bk_lesson_watch;
INSERT OR IGNORE INTO lesson_transcripts SELECT * FROM bk_lesson_transcripts;
INSERT OR IGNORE INTO lesson_transcript_parts SELECT * FROM bk_lesson_transcript_parts;
INSERT OR IGNORE INTO lesson_extras SELECT * FROM bk_lesson_extras;
DROP TABLE bk_lesson_progress;
DROP TABLE bk_lesson_attachments;
DROP TABLE bk_lesson_watch;
DROP TABLE bk_lesson_transcripts;
DROP TABLE bk_lesson_transcript_parts;
DROP TABLE bk_lesson_extras;

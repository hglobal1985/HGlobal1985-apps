-- 看完整版，分段的進度也跟著算（反過來也是，杜杜龍 2026-12-31）。
-- 1＝從另一種算進來的，自己沒有直接打開過：進度照算，但不列進「看到一半」。
ALTER TABLE watch ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;

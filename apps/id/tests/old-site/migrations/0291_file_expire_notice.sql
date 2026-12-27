-- 檔案總管第六批（杜杜龍 2026-12-19）：到期前通知設定到期日的人。
-- expire_by＝誰設的到期日（通知他）；expire_told＝已經為哪一個到期日通知過（改了日期會再通知一次）。
ALTER TABLE file_meta ADD COLUMN expire_by TEXT NOT NULL DEFAULT '';
ALTER TABLE file_meta ADD COLUMN expire_told TEXT NOT NULL DEFAULT '';

-- 刪除課程卡（教材卡）的「主講人、獎銜、職稱」與「無主講人」欄位（杜杜龍 2026-12-07：這些資訊已改成在教材編輯逐一個別設定，永久清除乾淨）。
-- 刪除前已確認：正式站 25 張有填主講人的課程卡，主講人都已經設在底下的教材上，不會遺失資訊。
ALTER TABLE courses DROP COLUMN teacher;
ALTER TABLE courses DROP COLUMN teacher_rank;
ALTER TABLE courses DROP COLUMN teacher_title;
ALTER TABLE courses DROP COLUMN no_speaker;

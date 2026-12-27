-- 教材也可以勾「總結」（杜杜龍 2026-12-04：新增／編輯教材一律同一種格式，含主題／總結）：
-- 影片教材（章節）維持每門課一個；其他教材每個區塊一個，由程式控管（clearSummaryInBlock），所以唯一索引只管章節。
DROP INDEX IF EXISTS lessons_one_summary;
CREATE UNIQUE INDEX lessons_one_summary ON lessons(course_id) WHERE is_summary = 1 AND kind = 'chapter';

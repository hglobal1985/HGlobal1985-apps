-- 章節與教材永久統一成「教材」（杜杜龍 2026-12-11）：單元只剩 material（教材）與 section（區塊標題）兩種。
-- 舊的 99 筆章節轉成教材；「總結每門課一個（只管章節）」的索引不再需要（規則已是每個區塊一個，由程式處理）。
DROP INDEX IF EXISTS lessons_one_summary;
UPDATE lessons SET kind = 'material' WHERE kind = 'chapter';
-- 保險：欄位的預設值仍是 chapter（SQLite 不能改預設值），任何漏寫 kind 的新增或舊版程式寫入的 chapter，一律自動改成 material。
CREATE TRIGGER IF NOT EXISTS lessons_kind_no_chapter_ai AFTER INSERT ON lessons WHEN NEW.kind = 'chapter' BEGIN UPDATE lessons SET kind = 'material' WHERE id = NEW.id; END;
CREATE TRIGGER IF NOT EXISTS lessons_kind_no_chapter_au AFTER UPDATE OF kind ON lessons WHEN NEW.kind = 'chapter' BEGIN UPDATE lessons SET kind = 'material' WHERE id = NEW.id; END;

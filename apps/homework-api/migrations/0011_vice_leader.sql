-- 副組長（杜杜龍 2026-12-02）：和組長一樣能確認／退回組員作業、看本組名單，由老師或本組組長指定，一組可有多位。
ALTER TABLE members ADD COLUMN is_vice INTEGER NOT NULL DEFAULT 0;

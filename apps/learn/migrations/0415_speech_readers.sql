-- 看得到逐字稿的人（杜杜龍 2026-12-28）：逐字稿只有超級管理員、這裡面的人、和雲端檔案的主人自己看得到。
CREATE TABLE transcript_readers (
  member_id TEXT PRIMARY KEY,
  by_id TEXT NOT NULL,
  created_at TEXT NOT NULL
) WITHOUT ROWID;

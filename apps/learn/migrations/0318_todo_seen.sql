-- 「今天」裡按了「確認沒問題」「略過」的事，下次不再列（負責：3 後台）
CREATE TABLE todo_seen (
  key TEXT PRIMARY KEY,                -- couple:夫妻編號@綁定時間、lost:影片編號@發現時間；同一件事又發生一次＝新的一筆
  by_id TEXT NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;

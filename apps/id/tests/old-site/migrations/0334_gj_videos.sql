-- 乾淨世界影片（杜杜龍 2026-12-23：新增 YouTube 的地方都可以貼乾淨世界，系統自動判斷來源）。
-- 向乾淨世界問過的公開資料記在這裡（標題、長度、尺寸、串流、封面、字幕），播放、封面、字幕都讀這張表；整張清掉也沒關係，會重問。
-- 教材仍存在 lessons：media_type 記 'mux'（這一欄的允許值寫死在資料表裡，要改得整張重建，會動到學習進度，所以不改），
-- media_ref 是乾淨世界的影片編號（1 開頭、20～40 個英數字；Mux 的編號 44 個字以上，不會混在一起）。程式一律用 contract/ganjing.ts 的 mediaKind()、gjSql() 分辨。
CREATE TABLE gj_videos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  seconds REAL NOT NULL DEFAULT 0,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  day TEXT,
  hls TEXT NOT NULL DEFAULT '',
  poster TEXT NOT NULL DEFAULT '',
  cap_url TEXT NOT NULL DEFAULT '',
  cap_label TEXT NOT NULL DEFAULT '',
  cues TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  checked_at TEXT NOT NULL
);
